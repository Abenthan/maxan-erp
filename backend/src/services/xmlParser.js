const { XMLParser } = require("fast-xml-parser");

const XML_PARSER_OPTIONS = {
  removeNSPrefix: true,
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  parseTagValue: false,
  trimValues: true,
  allowBooleanAttributes: true,
  isArray: (tagName) =>
    [
      "InvoiceLine",
      "CreditNoteLine",
      "DebitNoteLine",
      "TaxSubtotal",
      "UBLExtension",
      "AllowanceCharge",
      "PaymentMeans",
      "PrepaidPayment",
    ].includes(tagName),
};

function getText(obj) {
  if (typeof obj === "string") return obj;
  if (obj && typeof obj === "object" && "#text" in obj) return obj["#text"];
  return "";
}

function getAttr(obj, attr) {
  if (obj && typeof obj === "object" && `@_${attr}` in obj) return obj[`@_${attr}`];
  return "";
}

function safeArray(val) {
  if (Array.isArray(val)) return val;
  if (val == null) return [];
  return [val];
}

const MAX_EMBED_DEPTH = 6;

// Namespaces UBL/DIAN usados como respaldo cuando el XML embebido usa prefijos
// que estaban declarados en el documento contenedor (AttachedDocument).
const FALLBACK_NAMESPACES = {
  cac: "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
  cbc: "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
  ext: "urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2",
  sts: "dian:gov:co:facturaelectronica:Structures-2-1",
  ds: "http://www.w3.org/2000/09/xmldsig#",
  xsi: "http://www.w3.org/2001/XMLSchema-instance",
  xades: "http://uri.etsi.org/01903/v1.3.2#",
  xades141: "http://uri.etsi.org/01903/v1.4.1#",
  fe: "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2",
  nc: "urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2",
  dn: "urn:oasis:names:specification:ubl:schema:xsd:DebitNote-2",
};

function decodeXmlEntitiesOnce(str) {
  return String(str)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, "&");
}

// Algunos emisores escapan el XML embebido dos veces (&amp;lt;) o dejan
// entidades sin decodificar. Se intenta decodificar hasta 3 niveles.
function decodeXmlEntities(str, maxPasses = 3) {
  let value = String(str == null ? "" : str);
  for (let i = 0; i < maxPasses; i++) {
    const next = decodeXmlEntitiesOnce(value);
    if (next === value) break;
    value = next;
  }
  return value;
}

function escapeBareAmpersands(str) {
  return String(str).replace(/&(?!(?:[a-zA-Z][a-zA-Z0-9._-]*|#[0-9]+|#x[0-9a-fA-F]+);)/g, "&amp;");
}

function addMissingNamespaces(str) {
  const xml = String(str);
  const rootMatch = xml.match(/<([A-Za-z_][\w.-]*(?::[A-Za-z_][\w.-]*)?)(\s[^>]*)?>/);
  if (!rootMatch) return xml;

  const attrs = rootMatch[2] || "";
  const declared = new Set(Array.from(attrs.matchAll(/xmlns:([\w.-]+)\s*=/g), (m) => m[1]));
  const used = new Set(Array.from(xml.matchAll(/<\/?([\w.-]+):/g), (m) => m[1]));
  const missing = Object.entries(FALLBACK_NAMESPACES)
    .filter(([prefix]) => used.has(prefix) && !declared.has(prefix))
    .map(([prefix, uri]) => ` xmlns:${prefix}="${uri}"`);

  if (missing.length === 0) return xml;
  return xml.replace(rootMatch[0], `<${rootMatch[1]}${missing.join("")}${attrs}>`);
}

function buildXmlCandidates(xmlString) {
  const raw = String(xmlString == null ? "" : xmlString).trim();
  if (!raw) return [];

  const candidates = [];
  const push = (value) => {
    const text = String(value == null ? "" : value).trim();
    if (text && !candidates.includes(text)) candidates.push(text);
  };

  push(raw);

  // Texto antes de la declaración <?xml ... ?>
  const declarationIndex = raw.indexOf("<?xml");
  if (declarationIndex > 0) push(raw.slice(declarationIndex));

  // XML escapado (&lt;Invoice...) una o varias veces
  push(decodeXmlEntities(raw));

  // Ampersands sueltos y prefijos sin declaración xmlns
  for (const candidate of candidates.slice()) {
    push(escapeBareAmpersands(candidate));
    push(addMissingNamespaces(candidate));
    push(addMissingNamespaces(escapeBareAmpersands(candidate)));
  }

  return candidates;
}

function parseXmlLenient(xmlString) {
  const candidates = buildXmlCandidates(xmlString);
  if (candidates.length === 0) return null;

  for (const candidate of candidates) {
    try {
      const parsed = new XMLParser(XML_PARSER_OPTIONS).parse(candidate);
      if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
        return parsed;
      }
    } catch (_) {
      // se intenta con el siguiente candidato
    }
  }
  return null;
}

function extractInvoiceFromText(value, depth = 0) {
  if (depth > MAX_EMBED_DEPTH) return null;

  const text = typeof value === "string" ? value : getText(value);
  if (!text || typeof text !== "string") return null;

  const trimmed = text.trim();
  if (trimmed.length < 20) return null;
  if (!trimmed.includes("<") && !trimmed.includes("&lt;")) return null;

  const parsed = parseXmlLenient(trimmed);
  if (!parsed) return null;

  return parsed.Invoice || findInvoiceDeep(parsed, depth + 1);
}

function extractCreditNoteFromText(value, depth = 0) {
  if (depth > MAX_EMBED_DEPTH) return null;

  const text = typeof value === "string" ? value : getText(value);
  if (!text || typeof text !== "string") return null;

  const trimmed = text.trim();
  if (trimmed.length < 20) return null;
  if (!trimmed.includes("<") && !trimmed.includes("&lt;")) return null;

  const parsed = parseXmlLenient(trimmed);
  if (!parsed) return null;

  return parsed.CreditNote || findCreditNoteDeep(parsed, depth + 1);
}

function decodeBase64Xml(value) {
  const text = (getText(value) || "").replace(/\s+/g, "");
  if (text.length < 40 || text.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return "";

  try {
    const decoded = Buffer.from(text, "base64").toString("utf8");
    return decoded.includes("<") ? decoded : "";
  } catch (_) {
    return "";
  }
}

function extractPartyInfo(party) {
  if (!party) return {};
  const identifications = safeArray(party.PartyIdentification);
  const identification = identifications[0];
  const taxSchemes = safeArray(party.PartyTaxScheme);
  const taxScheme = taxSchemes[0];
  const legalEntities = safeArray(party.PartyLegalEntity);
  const legalEntity = legalEntities[0];
  const addresses = safeArray(party.PhysicalLocation?.Address);
  const address = addresses[0];
  const partyNames = safeArray(party.PartyName);
  const partyName = partyNames[0]?.Name;
  const contacts = safeArray(party.Contact);
  const contact = contacts[0];

  let idObj = identification?.ID;

  if (!idObj) {
    idObj = legalEntity?.CompanyID;
  }

  const idNum = (getText(idObj) || "").replace(/-.*$/, "");
  const digitoVerificacion = getText(idObj)?.includes("-")
    ? getText(idObj).split("-")[1]
    : "";
  const schemeID = getAttr(idObj, "schemeID") || getAttr(idObj, "schemeName");

  return {
    tipo_documento: schemeID || "31",
    numero_documento: idNum,
    digito_verificacion: digitoVerificacion,
    tipo_persona: "",
    razon_social:
      getText(legalEntity?.RegistrationName) ||
      getText(taxScheme?.RegistrationName) ||
      (partyName ? getText(partyName) : "") ||
      "",
    direccion: address ? getText(address.AddressLine?.Line) || "" : "",
    codigo_ciudad: address ? getText(address.ID) || "" : "",
    ciudad: address ? getText(address.CityName) || "" : "",
    codigo_departamento: "",
    departamento: address ? getText(address.CountrySubentity) || "" : "",
    codigo_postal: "",
    email: contact ? getText(contact.ElectronicMail) || "" : "",
    telefono: contact ? getText(contact.Telephone) || "" : "",
  };
}

function extractTotals(monetaryTotal) {
  if (!monetaryTotal) return {};
  return {
    valor_subtotal: parseFloat(getText(monetaryTotal.LineExtensionAmount)) || 0,
    valor_total_neto: parseFloat(getText(monetaryTotal.TaxExclusiveAmount)) || 0,
    valor_a_pagar: parseFloat(getText(monetaryTotal.PayableAmount)) || 0,
  };
}

function extractTaxes(taxTotal, invoiceLines) {
  const taxes = [];
  const totals = { valor_total_impuestos: 0, valor_iva: 0, valor_inc: 0, valor_ica: 0 };

  if (!taxTotal) return { taxes, ...totals };

  const taxTotals = safeArray(Array.isArray(taxTotal) ? taxTotal : [taxTotal]);

  for (const tt of taxTotals) {
    const subtotals = safeArray(tt.TaxSubtotal);
    for (const st of subtotals) {
      const taxCategory = st.TaxCategory;
      const taxScheme = taxCategory?.TaxScheme;
      const taxId = getText(taxScheme?.ID) || "";
      const percent = parseFloat(getText(taxCategory?.Percent)) || 0;
      const taxableAmount = parseFloat(getText(st.TaxableAmount)) || 0;
      const taxAmount = parseFloat(getText(st.TaxAmount)) || 0;

      totals.valor_total_impuestos += taxAmount;

      const mappedTax = {
        tipo_impuesto: taxId,
        nombre_impuesto: taxId === "01" ? "IVA" : taxId === "03" ? "INC" : taxId === "04" ? "ICA" : "",
        porcentaje: percent,
        base_gravable: taxableAmount,
        valor: taxAmount,
      };
      taxes.push(mappedTax);

      if (taxId === "01") totals.valor_iva += taxAmount;
      else if (taxId === "03") totals.valor_inc += taxAmount;
      else if (taxId === "04") totals.valor_ica += taxAmount;
    }
  }

  return { taxes, ...totals };
}

function extractLines(invoiceLines) {
  const items = [];
  const lines = safeArray(invoiceLines);
  for (const line of lines) {
    const item = line.Item || {};
    const price = line.Price || {};

    let valor_retencion_fuente = 0;
    const lineWithholding = line.WithholdingTaxTotal;
    if (lineWithholding) {
      const wtSubtotals = safeArray(lineWithholding.TaxSubtotal);
      for (const wt of wtSubtotals) {
        const wtCategory = wt.TaxCategory;
        const wtScheme = wtCategory?.TaxScheme;
        const wtId = getText(wtScheme?.ID) || "";
        if (wtId === "01") {
          valor_retencion_fuente += parseFloat(getText(wt.TaxAmount)) || 0;
        }
      }
    }

    items.push({
      numero_linea: parseInt(getText(line.ID)) || 0,
      descripcion: getText(item.Description) || "",
      codigo_producto: getText(item.SellersItemIdentification?.ID) || "",
      cantidad: parseFloat(getText(line.InvoicedQuantity)) || 0,
      unidad_medida: getAttr(line.InvoicedQuantity, "unitCode") || "UND",
      valor_unitario: parseFloat(getText(price.PriceAmount)) || 0,
      porcentaje_descuento: 0,
      valor_descuento: 0,
      valor_linea: parseFloat(getText(line.LineExtensionAmount)) || 0,
      valor_retencion_fuente,
    });
  }
  return items;
}

function extractCreditNoteLines(creditNoteLines) {
  const items = [];
  const lines = safeArray(creditNoteLines);

  for (const line of lines) {
    const item = line.Item || {};
    const price = line.Price || {};

    items.push({
      numero_linea: parseInt(getText(line.ID)) || 0,
      descripcion: getText(item.Description) || "",
      codigo_producto: getText(item.SellersItemIdentification?.ID) || "",
      cantidad: parseFloat(getText(line.CreditedQuantity)) || 0,
      unidad_medida: getAttr(line.CreditedQuantity, "unitCode") || "UND",
      valor_unitario: parseFloat(getText(price.PriceAmount)) || 0,
      porcentaje_descuento: 0,
      valor_descuento: 0,
      valor_linea: parseFloat(getText(line.LineExtensionAmount)) || 0,
    });
  }

  return items;
}

function extractWithholdingTax(withholdingTotal, invoiceLines) {
  let valor_retencion_fuente = 0;
  let valor_retencion_iva = 0;
  let valor_retencion_ica = 0;

  if (!withholdingTotal) return { valor_retencion_fuente, valor_retencion_iva, valor_retencion_ica };

  const wtTotals = safeArray(Array.isArray(withholdingTotal) ? withholdingTotal : [withholdingTotal]);

  for (const wt of wtTotals) {
    const subtotals = safeArray(wt.TaxSubtotal);
    for (const st of subtotals) {
      const wtCategory = st.TaxCategory;
      const wtScheme = wtCategory?.TaxScheme;
      const wtId = getText(wtScheme?.ID) || "";
      const taxAmount = parseFloat(getText(st.TaxAmount)) || 0;

      if (wtId === "01") valor_retencion_fuente += taxAmount;
      else if (wtId === "02") valor_retencion_iva += taxAmount;
      else if (wtId === "04") valor_retencion_ica += taxAmount;
    }
  }

  return { valor_retencion_fuente, valor_retencion_iva, valor_retencion_ica };
}

function extractInvoiceControl(extensions) {
  if (!extensions) return {};
  const extNodes = safeArray(extensions.UBLExtension);

  let result = {
    cufe: "",
    resolucion_numero: "",
    resolucion_fecha_desde: "",
    resolucion_fecha_hasta: "",
    resolucion_prefijo: "",
    resolucion_rango_desde: "",
    resolucion_rango_hasta: "",
  };

  for (const ext of extNodes) {
    const dianExt = ext.ExtensionContent?.DianExtensions;
    if (!dianExt) continue;
    const control = dianExt.InvoiceControl;
    if (!control) continue;
    const authPeriod = control.AuthorizationPeriod;

    if (!result.cufe) {
      result.cufe = getText(control.UUID) || getText(control.CUFE) || getText(control.CUDE) || "";
    }
    if (!result.resolucion_numero) result.resolucion_numero = getText(control.InvoiceAuthorization) || "";
    if (authPeriod) {
      if (!result.resolucion_fecha_desde) result.resolucion_fecha_desde = getText(authPeriod.StartDate) || "";
      if (!result.resolucion_fecha_hasta) result.resolucion_fecha_hasta = getText(authPeriod.EndDate) || "";
    }
    if (!result.resolucion_prefijo) result.resolucion_prefijo = getText(control.AuthorizedInvoices?.Prefix) || "";
    if (!result.resolucion_rango_desde) result.resolucion_rango_desde = getText(control.AuthorizedInvoices?.From) || "";
    if (!result.resolucion_rango_hasta) result.resolucion_rango_hasta = getText(control.AuthorizedInvoices?.To) || "";
  }

  return result;
}

function extractQRCode(extensions) {
  if (!extensions) return "";
  const extNodes = safeArray(extensions.UBLExtension);
  for (const ext of extNodes) {
    const dianExt = ext.ExtensionContent?.DianExtensions;
    if (!dianExt) continue;
    const issuer = dianExt.InvoiceIssuer;
    if (!issuer) continue;
    const sign = issuer.Identification?.DigitalSignature;
    if (!sign) continue;

    const qrNode = sign.QRCode || sign.Extension || sign.QR;
    if (qrNode) return getText(qrNode);
  }

  for (const ext of extNodes) {
    const dianExt = ext.ExtensionContent?.DianExtensions;
    if (!dianExt) continue;
    const control = dianExt.InvoiceControl;
    if (!control) continue;
    const qrNode = control.QRCode || control.QR;
    if (qrNode) return getText(qrNode);
  }

  return "";
}

function tryExtractInvoiceFromAttachment(attachment, depth = 0) {
  if (!attachment || depth > MAX_EMBED_DEPTH) return null;

  // Un AttachedDocument puede traer varios <cac:Attachment> (factura + respuesta DIAN)
  for (const att of safeArray(attachment)) {
    if (!att || typeof att !== "object") continue;

    for (const reference of safeArray(att.ExternalReference)) {
      const description =
        reference && typeof reference === "object" ? reference.Description : reference;
      const invoice = extractInvoiceFromText(description, depth + 1);
      if (invoice) return invoice;
    }

    for (const binary of safeArray(att.EmbeddedDocumentBinaryObject)) {
      const invoice = extractInvoiceFromText(decodeBase64Xml(binary), depth + 1);
      if (invoice) return invoice;
    }

    if (att.EmbeddedDocument) {
      const invoice =
        typeof att.EmbeddedDocument === "string"
          ? extractInvoiceFromText(att.EmbeddedDocument, depth + 1)
          : findInvoiceDeep(att.EmbeddedDocument, depth + 1);
      if (invoice) return invoice;
    }

    const nested = findInvoiceDeep(att, depth + 1);
    if (nested) return nested;
  }

  return null;
}

function tryExtractCreditNoteFromAttachment(attachment, depth = 0) {
  if (!attachment || depth > MAX_EMBED_DEPTH) return null;

  for (const att of safeArray(attachment)) {
    if (!att || typeof att !== "object") continue;

    for (const reference of safeArray(att.ExternalReference)) {
      const description =
        reference && typeof reference === "object" ? reference.Description : reference;
      const creditNote = extractCreditNoteFromText(description, depth + 1);
      if (creditNote) return creditNote;
    }

    for (const binary of safeArray(att.EmbeddedDocumentBinaryObject)) {
      const creditNote = extractCreditNoteFromText(decodeBase64Xml(binary), depth + 1);
      if (creditNote) return creditNote;
    }

    if (att.EmbeddedDocument) {
      const creditNote =
        typeof att.EmbeddedDocument === "string"
          ? extractCreditNoteFromText(att.EmbeddedDocument, depth + 1)
          : findCreditNoteDeep(att.EmbeddedDocument, depth + 1);
      if (creditNote) return creditNote;
    }

    const nested = findCreditNoteDeep(att, depth + 1);
    if (nested) return nested;
  }

  return null;
}

function describeAttachmentNode(attachment) {
  const parts = [];

  for (const att of safeArray(attachment)) {
    if (!att || typeof att !== "object") {
      parts.push(`nodo tipo ${typeof att}`);
      continue;
    }

    parts.push(`nodos ${Object.keys(att).join("/") || "(vacío)"}`);

    for (const reference of safeArray(att.ExternalReference)) {
      const description =
        reference && typeof reference === "object" ? reference.Description : reference;
      const text = typeof description === "string" ? description : getText(description);

      if (!text) {
        parts.push("Description vacía");
        continue;
      }

      const preview = String(text).replace(/\s+/g, " ").trim().slice(0, 120);
      parts.push(`Description de ${String(text).length} caracteres ("${preview}")`);
    }

    const binary = getText(att.EmbeddedDocumentBinaryObject);
    if (binary) parts.push(`EmbeddedDocumentBinaryObject de ${binary.length} caracteres`);
  }

  return parts.join("; ");
}

const EMBEDDED_DOC_LABELS = {
  Invoice: "factura (Invoice)",
  CreditNote: "nota crédito (CreditNote)",
  DebitNote: "nota débito (DebitNote)",
  ApplicationResponse: "respuesta o acuse de la DIAN (ApplicationResponse)",
  AttachedDocument: "documento contenedor (AttachedDocument)",
};

function detectEmbeddedDocumentType(attachment) {
  for (const att of safeArray(attachment)) {
    if (!att || typeof att !== "object") continue;

    for (const reference of safeArray(att.ExternalReference)) {
      const description =
        reference && typeof reference === "object" ? reference.Description : reference;
      const text = typeof description === "string" ? description : getText(description);
      if (!text) continue;

      const match = decodeXmlEntities(text).match(/<([A-Za-z_][\w.-]*(?::[A-Za-z_][\w.-]*)?)[\s/>]/);
      if (match) return match[1].split(":").pop();
    }
  }

  return "";
}

function buildInvoiceNotFoundMessage(rootKey, parsed) {
  if (!rootKey) {
    return (
      "No se encontró un elemento Invoice, AttachedDocument o ApplicationResponse en el XML. " +
      `Claves encontradas: ${Object.keys(parsed || {}).join(", ")}`
    );
  }

  if (rootKey === "ApplicationResponse") {
    return (
      "El XML es una respuesta o acuse de la DIAN (ApplicationResponse) y no contiene la factura. " +
      "Sube el AttachedDocument o el XML Invoice de la factura."
    );
  }

  const doc = parsed[rootKey];
  const attachment = doc && typeof doc === "object" ? doc.Attachment : null;

  if (!attachment) {
    return (
      `No se pudo extraer el Invoice del XML (${rootKey}): el documento no tiene un nodo ` +
      "Attachment con la factura embebida."
    );
  }

  const embeddedType = detectEmbeddedDocumentType(attachment);
  if (embeddedType && embeddedType !== "Invoice") {
    const label = EMBEDDED_DOC_LABELS[embeddedType] || `documento tipo ${embeddedType}`;
    return (
      `El XML contiene una ${label}, no una factura de compra. ` +
      "Este módulo solo registra facturas (Invoice); sube el XML de la factura."
    );
  }

  return (
    `No se pudo extraer el Invoice del XML (${rootKey}). ` +
    `Contenido de Attachment: ${describeAttachmentNode(attachment)}. ` +
    "El XML embebido no se pudo interpretar."
  );
}

function buildCreditNoteNotFoundMessage(rootKey, parsed) {
  if (!rootKey) {
    return (
      "No se encontró un elemento CreditNote, AttachedDocument o ApplicationResponse en el XML. " +
      `Claves encontradas: ${Object.keys(parsed || {}).join(", ")}`
    );
  }

  if (rootKey === "DebitNote") {
    return (
      "El XML es una nota débito (DebitNote). " +
      "Esta versión solo registra notas crédito (CreditNote)."
    );
  }

  if (rootKey === "Invoice") {
    return (
      "El XML es una factura (Invoice), no una nota crédito. " +
      "Usa el módulo de facturación para registrar facturas."
    );
  }

  if (rootKey === "ApplicationResponse") {
    return (
      "El XML es una respuesta o acuse de la DIAN (ApplicationResponse) y no contiene la nota crédito. " +
      "Sube el AttachedDocument o el XML CreditNote de la nota crédito."
    );
  }

  const doc = parsed[rootKey];
  const attachment = doc && typeof doc === "object" ? doc.Attachment : null;

  if (!attachment) {
    return (
      `No se pudo extraer el CreditNote del XML (${rootKey}): el documento no tiene un nodo ` +
      "Attachment con la nota crédito embebida."
    );
  }

  const embeddedType = detectEmbeddedDocumentType(attachment);
  if (embeddedType && embeddedType !== "CreditNote") {
    const label = EMBEDDED_DOC_LABELS[embeddedType] || `documento tipo ${embeddedType}`;
    return (
      `El XML contiene una ${label}, no una nota crédito. ` +
      "Este módulo solo registra notas crédito (CreditNote)."
    );
  }

  return (
    `No se pudo extraer el CreditNote del XML (${rootKey}). ` +
    `Contenido de Attachment: ${describeAttachmentNode(attachment)}. ` +
    "El XML embebido no se pudo interpretar."
  );
}

function parseInvoiceXML(xmlString) {
  const parsed = parseXmlLenient(xmlString);
  if (!parsed) {
    throw new Error(
      "El archivo no es un XML válido o está vacío. Verifica que sea el XML original de la factura."
    );
  }

  const rootKeys = Object.keys(parsed);
  const rootKey = rootKeys.find(
    (k) =>
      k === "Invoice" ||
      k === "AttachedDocument" ||
      k === "ApplicationResponse"
  );

  let invoice = null;
  if (rootKey === "Invoice") {
    invoice = parsed.Invoice;
  } else if (rootKey === "AttachedDocument") {
    const doc = parsed.AttachedDocument;
    invoice = tryExtractInvoiceFromAttachment(doc && doc.Attachment) ||
              (doc && doc.Invoice) ||
              findInvoiceDeep(doc);
  } else if (rootKey === "ApplicationResponse") {
    const doc = parsed.ApplicationResponse;
    invoice = (doc && doc.Invoice) ||
              findInvoiceDeep(doc);
  }

  if (!invoice) {
    invoice = findInvoiceDeep(parsed);
  }

  if (!invoice) {
    throw new Error(buildInvoiceNotFoundMessage(rootKey, parsed));
  }

  const supplierParty = invoice.AccountingSupplierParty?.Party;
  const customerParty = invoice.AccountingCustomerParty?.Party;

  const monetaryTotal = invoice.LegalMonetaryTotal;
  const taxTotal = invoice.TaxTotal;
  const invoiceLines = invoice.InvoiceLine;
  const extensions = invoice.UBLExtensions;
  const paymentMeans = invoice.PaymentMeans;

  const emisor = extractPartyInfo(supplierParty);
  const receptor = extractPartyInfo(customerParty);

  const invoiceControl = extractInvoiceControl(extensions);

  if (!invoiceControl.cufe) {
    invoiceControl.cufe = getText(invoice.UUID) || getText(invoice.CUFE) || getText(invoice.CUDE) || "";
  }

  const { taxes, valor_total_impuestos, valor_iva, valor_inc, valor_ica } =
    extractTaxes(taxTotal, invoiceLines);

  const items = extractLines(invoiceLines);

  const withholding = invoice.WithholdingTaxTotal;
  const retenciones = extractWithholdingTax(withholding, invoiceLines);

  const hasPerItemRetenciones = items.some((it) => it.valor_retencion_fuente > 0);
  if (!hasPerItemRetenciones && retenciones.valor_retencion_fuente > 0 && items.length > 0) {
    const subtotalTotal = items.reduce((s, it) => s + (it.valor_linea || 0), 0);
    if (subtotalTotal > 0) {
      for (const item of items) {
        item.valor_retencion_fuente = Math.round(
          (retenciones.valor_retencion_fuente * (item.valor_linea / subtotalTotal)) * 100
        ) / 100;
      }
    }
  }

  const totals = extractTotals(monetaryTotal);

  const paymentMeansList = safeArray(paymentMeans);
  const medioPago = paymentMeansList.length > 0 ? getText(paymentMeansList[0].PaymentMeansCode) || "" : "";
  const fechaVencPago = paymentMeansList.length > 0
    ? getText(paymentMeansList[0].PaymentDueDate) || getText(paymentMeansList[0].PaymentID) || ""
    : "";

  const qrCode = extractQRCode(extensions);

  const numeroCompleto = getText(invoice.ID) || "";
  const prefijo = invoiceControl.resolucion_prefijo || "";
  const numero = numeroCompleto.startsWith(prefijo)
    ? numeroCompleto.slice(prefijo.length)
    : numeroCompleto;

  return {
    cufe: invoiceControl.cufe || "",
    prefijo,
    numero,
    numero_completo: numeroCompleto,
    tipo_documento_code: getText(invoice.InvoiceTypeCode) || "",
    customization_id: getText(invoice.CustomizationID) || "",
    fecha_emision: getText(invoice.IssueDate) || "",
    hora_emision: getText(invoice.IssueTime) || "",
    fecha_vencimiento: getText(invoice.DueDate) || "",
    moneda: getText(invoice.DocumentCurrencyCode) || "COP",
    ...totals,
    valor_descuento: 0,
    valor_recargo: 0,
    valor_total_bruto: totals.valor_subtotal || 0,
    valor_total_impuestos,
    valor_iva,
    valor_inc,
    valor_ica,
    ...retenciones,
    valor_anticipos: 0,
    medio_pago_code: medioPago,
    fecha_vencimiento_pago: fechaVencPago || getText(invoice.DueDate) || "",
    periodo_facturacion: "",
    qr_code: qrCode,
    ...invoiceControl,
    emisor,
    receptor,
    items,
    impuestos: taxes,
  };
}

function findInvoiceDeep(node, depth = 0) {
  if (node == null || depth > MAX_EMBED_DEPTH) return null;

  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findInvoiceDeep(item, depth + 1);
      if (found) return found;
    }
    return null;
  }

  if (typeof node === "string") {
    return extractInvoiceFromText(node, depth);
  }

  if (typeof node !== "object") return null;
  if (node.Invoice) return node.Invoice;

  for (const key of Object.keys(node)) {
    const found = findInvoiceDeep(node[key], depth + 1);
    if (found) return found;
  }
  return null;
}

function findCreditNoteDeep(node, depth = 0) {
  if (node == null || depth > MAX_EMBED_DEPTH) return null;

  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findCreditNoteDeep(item, depth + 1);
      if (found) return found;
    }
    return null;
  }

  if (typeof node === "string") {
    return extractCreditNoteFromText(node, depth);
  }

  if (typeof node !== "object") return null;
  if (node.CreditNote) return node.CreditNote;

  for (const key of Object.keys(node)) {
    const found = findCreditNoteDeep(node[key], depth + 1);
    if (found) return found;
  }
  return null;
}

function parseCreditNoteXML(xmlString) {
  const parsed = parseXmlLenient(xmlString);
  if (!parsed) {
    throw new Error(
      "El archivo no es un XML válido o está vacío. Verifica que sea el XML original de la nota crédito."
    );
  }

  const rootKey = Object.keys(parsed).find(
    (k) =>
      k === "CreditNote" ||
      k === "AttachedDocument" ||
      k === "ApplicationResponse" ||
      k === "DebitNote" ||
      k === "Invoice"
  );

  let creditNote = null;
  if (rootKey === "CreditNote") {
    creditNote = parsed.CreditNote;
  } else if (rootKey === "AttachedDocument") {
    const doc = parsed.AttachedDocument;
    creditNote =
      tryExtractCreditNoteFromAttachment(doc && doc.Attachment) ||
      (doc && doc.CreditNote) ||
      findCreditNoteDeep(doc);
  } else if (rootKey === "ApplicationResponse") {
    const doc = parsed.ApplicationResponse;
    creditNote = (doc && doc.CreditNote) || findCreditNoteDeep(doc);
  }

  if (!creditNote) {
    creditNote = findCreditNoteDeep(parsed);
  }

  if (!creditNote) {
    throw new Error(buildCreditNoteNotFoundMessage(rootKey, parsed));
  }

  const supplierParty = creditNote.AccountingSupplierParty?.Party;
  const customerParty = creditNote.AccountingCustomerParty?.Party;
  const monetaryTotal = creditNote.LegalMonetaryTotal;
  const taxTotal = creditNote.TaxTotal;
  const creditNoteLines = creditNote.CreditNoteLine;

  const emisor = extractPartyInfo(supplierParty);
  const receptor = extractPartyInfo(customerParty);
  const totals = extractTotals(monetaryTotal);
  const { taxes, valor_total_impuestos, valor_iva, valor_inc, valor_ica } =
    extractTaxes(taxTotal, creditNoteLines);
  const items = extractCreditNoteLines(creditNoteLines);

  const billingRefs = safeArray(creditNote.BillingReference);
  const billingRef = billingRefs[0] || {};
  const invoiceRef = billingRef.InvoiceDocumentReference || {};
  const discrepancy = creditNote.DiscrepancyResponse || {};

  const cude =
    getText(creditNote.UUID) ||
    getText(creditNote.CUDE) ||
    getText(creditNote.CUFE) ||
    "";
  const numeroCompleto = getText(creditNote.ID) || "";

  return {
    cude,
    numero: numeroCompleto,
    numero_completo: numeroCompleto,
    tipo_nota_code: getText(creditNote.CreditNoteTypeCode) || "91",
    customization_id: getText(creditNote.CustomizationID) || "",
    fecha_emision: getText(creditNote.IssueDate) || "",
    hora_emision: getText(creditNote.IssueTime) || "",
    moneda: getText(creditNote.DocumentCurrencyCode) || "COP",
    ...totals,
    valor_total: totals.valor_a_pagar || 0,
    valor_total_impuestos,
    valor_iva,
    valor_inc,
    valor_ica,
    motivo: getText(creditNote.Note) || "",
    response_code: getText(discrepancy.ResponseCode) || "",
    response_description: getText(discrepancy.Description) || "",
    ref_factura_numero:
      getText(invoiceRef.ID) || getText(discrepancy.ReferenceID) || "",
    ref_factura_cude:
      getText(invoiceRef.UUID) ||
      getText(invoiceRef.CUDE) ||
      getText(invoiceRef.CUFE) ||
      "",
    ref_factura_fecha: getText(invoiceRef.IssueDate) || "",
    emisor,
    receptor,
    items,
    impuestos: taxes,
  };
}

function parseDebitNoteXML() {
  throw new Error(
    "Las notas débito no están soportadas en esta versión. Usa el módulo de notas crédito."
  );
}

module.exports = { parseInvoiceXML, parseCreditNoteXML, parseDebitNoteXML };

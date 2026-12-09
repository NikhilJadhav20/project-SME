import React, { useState } from "react";
import {
  downloadReportAsDocx,
  downloadReportAsPdf,
  downloadReportAsPptx,
} from "./reportDownloads";
import { API_URL } from "../config";

const reportFormats = {
  pdf: { label: "PDF", extension: "pdf", mimeType: "application/pdf", create: downloadReportAsPdf },
  docx: {
    label: "Word",
    extension: "docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    create: downloadReportAsDocx,
  },
  pptx: {
    label: "PowerPoint",
    extension: "pptx",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    create: downloadReportAsPptx,
  },
};

const money = (value) => {
  const number = Number(String(value).replace(/[^\d.-]/g, ""));
  return Number.isFinite(number) ? number.toLocaleString() : value;
};

function extractMetrics(content) {
  const patterns = [
    { label: "Total records", regex: /total records[^\d]*(\d[\d,]*)/i, tone: "blue" },
    { label: "Phone numeric total", regex: /phone[^\n]*total[^\d]*(\d[\d,]*)/i, tone: "orange" },
    { label: "Average phone value", regex: /average[^\n]*phone[^\d]*(\d[\d,.]*)/i, tone: "purple" },
    { label: "Email completeness", regex: /(\d{1,3})%[^\n]*(?:email|record)/i, tone: "green" },
  ];
  return patterns.map((item) => { const match = content.match(item.regex); return match ? { ...item, value: item.label.includes("completeness") ? `${match[1]}%` : money(match[1]) } : null; }).filter(Boolean);
}

function sectionTone(title) {
  if (/risk|anomal/i.test(title)) return "risk";
  if (/action|next|recommend/i.test(title)) return "action";
  if (/win|good|strength/i.test(title)) return "win";
  return "insight";
}

function cleanLine(line) {
  return line.replace(/^[-*•\d.)]+\s*/, "").replace(/\*\*/g, "").replace(/`/g, "").trim();
}

function InsightReport({ content, analysis, metricNames, reportId, createdAt, token, businessName = "SME DataWise" }) {
  const [exportState, setExportState] = useState("");
  const [whatsappOpen, setWhatsappOpen] = useState(false);
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [whatsappFormat, setWhatsappFormat] = useState("pdf");
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [whatsappBusy, setWhatsappBusy] = useState(false);
  const [whatsappState, setWhatsappState] = useState("");
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailAddress, setEmailAddress] = useState("");
  const [emailFormat, setEmailFormat] = useState("pdf");
  const [emailConsent, setEmailConsent] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailState, setEmailState] = useState("");
  const metrics = extractMetrics(content);
  const lines = content.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const sections = [];
  let current = { title: "AI summary", items: [] };
  lines.forEach((line) => {
    const heading = line.match(/^#{1,4}\s+(.+)|^\*\*(.+?)\*\*\s*:?$/);
    if (heading) {
      if (current.items.length) sections.push(current);
      current = { title: (heading[1] || heading[2]).replace(/[:*_]/g, "").trim(), items: [] };
    } else if (!/^\|?\s*-{2,}/.test(line) && !/^\|\s*Category|^\|\s*Metric/i.test(line)) {
      const value = cleanLine(line.replace(/^\|\s*|\s*\|$/g, "").replace(/\s*\|\s*/g, " • "));
      if (value) current.items.push(value);
    }
  });
  if (current.items.length) sections.push(current);
  const isReport = metrics.length > 0 || sections.length > 1 || /weekly executive report|actionable recommendations/i.test(content);

  if (!isReport) return <div className="chat-plain-content">{content}</div>;

  const exportReport = async (format, download) => {
    setExportState(`Preparing ${format}…`);
    try {
      if (analysis) {
        await download(content, analysis, metricNames);
      } else {
        await download(content);
      }
      setExportState(`${format} downloaded`);
    } catch (error) {
      setExportState(`Could not create ${format}. Please try again.`);
    }
  };
  const sendReportToWhatsApp = async (event) => {
    event.preventDefault();
    const recipient = whatsappNumber.replace(/[^\d+]/g, "");
    if (!/^\+[1-9]\d{7,14}$/.test(recipient)) {
      setWhatsappState("Enter a valid international phone number with + and country code, such as +91 9876543210.");
      return;
    }
    if (!whatsappConsent) {
      setWhatsappState("Confirm that the recipient agreed to receive this report on WhatsApp.");
      return;
    }
    setWhatsappBusy(true);
    setWhatsappState("Preparing and sending the report…");
    try {
      const selectedFormat = reportFormats[whatsappFormat];
      const blob = await selectedFormat.create(content, analysis, metricNames, { download: false, businessName });
      if (!(blob instanceof Blob)) throw new Error("Could not prepare the report file.");
      const businessSlug = businessName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "business";
      const filename = `${businessSlug}-report-${new Date().toISOString().slice(0, 10)}.${selectedFormat.extension}`;
      const formData = new FormData();
      formData.append("recipient", recipient);
      formData.append("consent", "true");
      formData.append("report", new File([blob], filename, { type: selectedFormat.mimeType }));
      const response = await fetch(`${API_URL}/api/reports/whatsapp`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "WhatsApp could not send the report.");
      setWhatsappState(`WhatsApp accepted the ${selectedFormat.label} report for sending to ${recipient}.`);
    } catch (error) {
      setWhatsappState(error.message || "Could not send this report to WhatsApp.");
    } finally {
      setWhatsappBusy(false);
    }
  };
  const sendReportByEmail = async (event) => {
    event.preventDefault();
    const recipient = emailAddress.trim();
    if (recipient.length > 254 || !/^\S+@\S+\.\S+$/.test(recipient)) {
      setEmailState("Enter a valid email address.");
      return;
    }
    if (!emailConsent) {
      setEmailState("Confirm that the recipient agreed to receive this report by email.");
      return;
    }
    setEmailBusy(true);
    setEmailState("Preparing and sending the report…");
    try {
      const selectedFormat = reportFormats[emailFormat];
      const blob = await selectedFormat.create(content, analysis, metricNames, { download: false, businessName });
      if (!(blob instanceof Blob)) throw new Error("Could not prepare the report file.");
      const businessSlug = businessName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "business";
      const filename = `${businessSlug}-report-${new Date().toISOString().slice(0, 10)}.${selectedFormat.extension}`;
      const formData = new FormData();
      formData.append("recipient", recipient);
      formData.append("consent", "true");
      formData.append("report", new File([blob], filename, { type: selectedFormat.mimeType }));
      const response = await fetch(`${API_URL}/api/reports/email`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Email could not send the report.");
      setEmailState(`Report sent to ${recipient}.`);
    } catch (error) {
      setEmailState(error.message || "Could not email this report.");
    } finally {
      setEmailBusy(false);
    }
  };
  const generatedLabel = createdAt && Number.isFinite(Date.parse(createdAt))
    ? `Generated ${new Date(createdAt).toLocaleString()}`
    : "Generated from your uploaded dataset";

  return <div className="insight-report">
    <div className="insight-report-head">
      <div><span className="report-eyebrow">DATAWISE AI ANALYSIS</span><h3>Executive data brief</h3><p>{generatedLabel}{reportId ? ` · Report ${reportId}` : ""}</p></div>
      <span className="report-badge">✦ AI reviewed</span>
    </div>
    {metrics.length > 0 && <div className="report-metrics">{metrics.map((metric) => <div className={`report-metric ${metric.tone}`} key={metric.label}><span>{metric.label}</span><strong>{metric.value}</strong><small>from uploaded data</small></div>)}</div>}
    <div className="report-sections">{sections.slice(0, 6).map((section, index) => <article className={`report-section ${sectionTone(section.title)}`} key={`${section.title}-${index}`}><div className="report-section-title"><span>{sectionTone(section.title) === "risk" ? "!" : sectionTone(section.title) === "action" ? "→" : sectionTone(section.title) === "win" ? "✓" : "✦"}</span><h4>{section.title}</h4></div><ul>{section.items.slice(0, 8).map((item, itemIndex) => <li key={`${item}-${itemIndex}`}>{item}</li>)}</ul></article>)}</div>
    <div className="report-export">
      <span className="report-export-label">Download this report</span>
      <div className="report-export-buttons">
        <button type="button" onClick={() => exportReport("PPTX", downloadReportAsPptx)}>PowerPoint</button>
        <button type="button" onClick={() => exportReport("PDF", downloadReportAsPdf)}>PDF</button>
        <button type="button" onClick={() => exportReport("Word", downloadReportAsDocx)}>Word (.docx)</button>
      </div>
      <span className="report-export-status" role="status" aria-live="polite">{exportState}</span>
    </div>
    {token && <div className="report-whatsapp">
      {!whatsappOpen
        ? <button className="report-whatsapp-open" type="button" onClick={() => setWhatsappOpen(true)}>Send on WhatsApp</button>
        : <form className="report-whatsapp-form" onSubmit={sendReportToWhatsApp}>
          <label>
            WhatsApp number
            <input
              type="tel"
              value={whatsappNumber}
              onChange={(event) => setWhatsappNumber(event.target.value)}
              placeholder="+91 9876543210"
              autoComplete="tel"
              required
            />
          </label>
          <label>
            File format
            <select value={whatsappFormat} onChange={(event) => setWhatsappFormat(event.target.value)}>
              <option value="pdf">PDF</option>
              <option value="docx">Word (.docx)</option>
              <option value="pptx">PowerPoint (.pptx)</option>
            </select>
          </label>
          <label className="report-whatsapp-consent">
            <input
              type="checkbox"
              checked={whatsappConsent}
              onChange={(event) => setWhatsappConsent(event.target.checked)}
            />
            The recipient has agreed to receive this report on WhatsApp.
          </label>
          <p>Sent by the SME DataWise WhatsApp Business profile. Use the country code; Meta may require an approved template if the recipient has not messaged the business in the last 24 hours.</p>
          <div className="report-whatsapp-actions">
            <button type="submit" disabled={whatsappBusy || !whatsappConsent}>{whatsappBusy ? "Sending…" : "Send report"}</button>
            <button type="button" onClick={() => { setWhatsappOpen(false); setWhatsappState(""); }} disabled={whatsappBusy}>Cancel</button>
          </div>
          <span className="report-export-status" role="status" aria-live="polite">{whatsappState}</span>
        </form>}
    </div>}
    {token && <div className="report-email report-whatsapp">
      {!emailOpen
        ? <button className="report-email-open report-whatsapp-open" type="button" onClick={() => setEmailOpen(true)}>Send by email</button>
        : <form className="report-email-form report-whatsapp-form" onSubmit={sendReportByEmail}>
          <label>
            Recipient email
            <input
              type="email"
              value={emailAddress}
              onChange={(event) => setEmailAddress(event.target.value)}
              placeholder="name@example.com"
              autoComplete="email"
              required
            />
          </label>
          <label>
            File format
            <select value={emailFormat} onChange={(event) => setEmailFormat(event.target.value)}>
              <option value="pdf">PDF</option>
              <option value="docx">Word (.docx)</option>
              <option value="pptx">PowerPoint (.pptx)</option>
            </select>
          </label>
          <label className="report-email-consent report-whatsapp-consent">
            <input
              type="checkbox"
              checked={emailConsent}
              onChange={(event) => setEmailConsent(event.target.checked)}
            />
            The recipient has agreed to receive this report by email.
          </label>
          <p>Sent from the configured SME DataWise email address. SMTP must be configured on the backend.</p>
          <div className="report-email-actions report-whatsapp-actions">
            <button type="submit" disabled={emailBusy || !emailConsent}>{emailBusy ? "Sending…" : "Send report"}</button>
            <button type="button" onClick={() => { setEmailOpen(false); setEmailState(""); }} disabled={emailBusy}>Cancel</button>
          </div>
          <span className="report-export-status" role="status" aria-live="polite">{emailState}</span>
        </form>}
    </div>}
  </div>;
}

export default InsightReport;

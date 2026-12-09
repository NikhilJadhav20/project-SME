import { act, fireEvent, render, screen } from "@testing-library/react";
import InsightReport from "./InsightReport";
import {
  downloadReportAsDocx,
  downloadReportAsPdf,
  downloadReportAsPptx,
} from "./reportDownloads";
import { API_URL } from "../config";

jest.mock("./reportDownloads", () => ({
  downloadReportAsDocx: jest.fn(() => Promise.resolve()),
  downloadReportAsPdf: jest.fn(() => Promise.resolve()),
  downloadReportAsPptx: jest.fn(() => Promise.resolve()),
}));

afterEach(() => jest.clearAllMocks());

test("shows report exports and downloads the generated report content", async () => {
  const report = "## Weekly executive report\nRevenue grew 12%.\n\n## Next actions\n- Review the north region.";
  render(<InsightReport content={report} />);

  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "PowerPoint" }));
    await Promise.resolve();
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "PDF" }));
    await Promise.resolve();
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Word (.docx)" }));
    await Promise.resolve();
  });

  expect(downloadReportAsPptx).toHaveBeenCalledWith(report);
  expect(downloadReportAsPdf).toHaveBeenCalledWith(report);
  expect(downloadReportAsDocx).toHaveBeenCalledWith(report);
});

test("does not show export controls for ordinary chat answers", () => {
  render(<InsightReport content="Here is a short answer." />);
  expect(screen.queryByRole("button", { name: "PDF" })).not.toBeInTheDocument();
});

test("sends a selected report format to an opted-in WhatsApp number", async () => {
  const report = "## Weekly executive report\nRevenue grew 12%.";
  downloadReportAsPdf.mockResolvedValue(new Blob(["pdf-report"], { type: "application/pdf" }));
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ ok: true, messageId: "wamid-test" }),
  });
  render(<InsightReport content={report} token="session-token" />);

  fireEvent.click(screen.getByRole("button", { name: "Send on WhatsApp" }));
  fireEvent.change(screen.getByRole("textbox", { name: "WhatsApp number" }), {
    target: { value: "+1 (415) 555-2671" },
  });
  fireEvent.click(screen.getByRole("checkbox", { name: /recipient has agreed/i }));
  fireEvent.click(screen.getByRole("button", { name: "Send report" }));

  expect(await screen.findByText(/accepted the PDF report for sending/i)).toBeInTheDocument();
  expect(downloadReportAsPdf).toHaveBeenCalledWith(
    report,
    undefined,
    undefined,
    { download: false, businessName: "SME DataWise" },
  );
  const [url, options] = global.fetch.mock.calls[0];
  expect(url).toBe(`${API_URL}/api/reports/whatsapp`);
  expect(options.method).toBe("POST");
  expect(options.headers).toEqual({ Authorization: "Bearer session-token" });
  expect(options.body.get("recipient")).toBe("+14155552671");
  expect(options.body.get("consent")).toBe("true");
  expect(options.body.get("report").name).toMatch(/sme-datawise-report-.*\.pdf$/);
});

test("sends a selected report format to an opted-in email address", async () => {
  const report = "## Weekly executive report\nRevenue grew 12%.";
  downloadReportAsPdf.mockResolvedValue(new Blob(["pdf-report"], { type: "application/pdf" }));
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ ok: true }),
  });
  render(<InsightReport content={report} token="session-token" />);

  fireEvent.click(screen.getByRole("button", { name: "Send by email" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Recipient email" }), {
    target: { value: "recipient@example.com" },
  });
  fireEvent.click(screen.getByRole("checkbox", { name: /recipient has agreed/i }));
  fireEvent.click(screen.getByRole("button", { name: "Send report" }));

  expect(await screen.findByText("Report sent to recipient@example.com.")).toBeInTheDocument();
  const [url, options] = global.fetch.mock.calls[0];
  expect(url).toBe(`${API_URL}/api/reports/email`);
  expect(options.method).toBe("POST");
  expect(options.headers).toEqual({ Authorization: "Bearer session-token" });
  expect(options.body.get("recipient")).toBe("recipient@example.com");
  expect(options.body.get("consent")).toBe("true");
  expect(options.body.get("report").name).toMatch(/sme-datawise-report-.*\.pdf$/);
});

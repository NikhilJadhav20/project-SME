import { fireEvent, render, screen } from "@testing-library/react";
import Dashboard from "./Dashboard";

test("shows only the metrics selected for the workspace and uses matching data", () => {
  const onOpenAI = jest.fn();
  render(
    <Dashboard
      analysis={{
        sourceName: "operations.csv",
        rows: [{ region: "North", revenue: 42, customers: 99, stock_units: 7 }],
        columns: ["region", "revenue", "customers", "stock_units"],
        totals: { revenue: 42, customers: 99, stock_units: 7 },
        rowCount: 1,
      }}
      workspace={{ category: "Manufacturing", metrics: ["Revenue / income", "Customers / users", "Operations", "Projects / tasks", "Inventory / assets"] }}
      user={{ name: "Sam Example" }}
      onAddData={() => {}}
      onOpenAI={onOpenAI}
    />,
  );

  expect(screen.getByText("Revenue / income")).toBeInTheDocument();
  expect(screen.getByText("Inventory / assets")).toBeInTheDocument();
  expect(screen.getAllByText("42")).toHaveLength(2);
  expect(screen.getAllByText("7")).toHaveLength(2);
  expect(screen.getAllByText("No matching data")).toHaveLength(2);
  expect(screen.getByText("Total customers from 1 records")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: /welcome, sam/i })).toBeInTheDocument();
  expect(screen.getByRole("img", { name: /uploaded data bar chart showing revenue grouped by region/i })).toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox", { name: "Chart type" }), { target: { value: "pie" } });
  expect(screen.getByRole("img", { name: /uploaded data pie chart showing revenue grouped by region/i })).toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox", { name: "Measure" }), { target: { value: "stock_units" } });
  expect(screen.getByRole("img", { name: /uploaded data pie chart showing stock_units grouped by region/i })).toBeInTheDocument();
  screen.getByRole("button", { name: /ask ai/i }).click();
  expect(onOpenAI).toHaveBeenCalledTimes(1);
});

test("maps common CSV headers and counts unique customer IDs", () => {
  const { container } = render(
    <Dashboard
      analysis={{
        sourceName: "sales.csv",
        rows: [
          { Date: "2026-09-01", "Net Sales": "1000", "Customer ID": "C001", Product: "Widget", Quantity: "3" },
          { Date: "2026-09-02", "Net Sales": "250", "Customer ID": "C001", Product: "Widget", Quantity: "2" },
          { Date: "2026-09-03", "Net Sales": "250", "Customer ID": "C002", Product: "Gadget", Quantity: "4" },
        ],
        columns: [],
        totals: { "Net Sales": 1500, Quantity: 9 },
      }}
      workspace={{ category: "Retail", metrics: ["Revenue / income", "Customers / users", "Operations", "Projects / tasks", "Inventory / assets"] }}
      onAddData={() => {}}
      onOpenAI={() => {}}
    />,
  );

  const cards = container.querySelectorAll(".adaptive-kpi");
  expect(cards[0]).toHaveTextContent("1,500");
  expect(cards[1]).toHaveTextContent("2");
  expect(cards[1]).toHaveTextContent("Unique Customer ID values");
  expect(cards[2]).toHaveTextContent("No matching data");
  expect(cards[3]).toHaveTextContent("No matching data");
  expect(cards[4]).toHaveTextContent("9");
});

test("shows a separate metric-specific chart on each workspace metric page", () => {
  const analysis = {
    sourceName: "sales.csv",
    rows: [
      { Date: "2026-09-01", "Net Sales": "1000", "Customer ID": "C001", Product: "Widget", Quantity: "3" },
      { Date: "2026-09-02", "Net Sales": "250", "Customer ID": "C001", Product: "Widget", Quantity: "2" },
      { Date: "2026-09-03", "Net Sales": "250", "Customer ID": "C002", Product: "Gadget", Quantity: "4" },
    ],
    columns: ["Date", "Net Sales", "Customer ID", "Product", "Quantity"],
    totals: { "Net Sales": 1500, Quantity: 9 },
  };
  const dashboardFor = (metric) => (
    <Dashboard
      analysis={analysis}
      workspace={{ category: "Retail", metrics: [metric] }}
      onAddData={() => {}}
      onOpenAI={() => {}}
    />
  );
  const { rerender } = render(dashboardFor("Revenue / income"));

  expect(screen.getByRole("heading", { name: "Revenue / income chart" })).toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: "Measure" })).toHaveValue("Net Sales");
  expect(screen.getByRole("img", { name: /bar chart showing Net Sales grouped by Date/i })).toBeInTheDocument();

  rerender(dashboardFor("Customers / users"));
  expect(screen.getByRole("combobox", { name: "Measure" })).toHaveValue("__unique_customers__");
  expect(screen.getByRole("img", { name: /bar chart showing Unique customers grouped by Product/i })).toBeInTheDocument();

  rerender(dashboardFor("Inventory / assets"));
  expect(screen.getByRole("combobox", { name: "Measure" })).toHaveValue("Quantity");
  expect(screen.getByRole("combobox", { name: "Group by" })).toHaveValue("Product");
  fireEvent.change(screen.getByRole("combobox", { name: "Chart type" }), { target: { value: "area" } });
  expect(screen.getByRole("img", { name: /area chart showing Quantity grouped by Product/i })).toBeInTheDocument();

  rerender(dashboardFor("Operations"));
  expect(screen.getByText("No columns related to Operations were found in this dataset.")).toBeInTheDocument();
});

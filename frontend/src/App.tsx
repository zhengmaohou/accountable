import { FileText, Package, Receipt } from "lucide-react";
import { useEffect } from "react";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";

import { MoneySection } from "./bills/MoneySection";
import { OrganizationBills } from "./bills/OrganizationBills";
import { Bill } from "./bills/pages/Bill";
import { Bills } from "./bills/pages/Bills";
import { SettingsPage } from "./company/SettingsPage";
import { Icon } from "./components/Icon";
import { MissingRecord } from "./components/MissingRecord";
import type { RecordPanel } from "./components/RecordLayout";
import { Search } from "./components/Search";
import { Shell, type Section } from "./components/Shell";
import { SignedIn } from "./components/SignIn";
import { OrganizationForm } from "./crm/forms/OrganizationForm";
import { Contact } from "./crm/pages/Contact";
import { Dashboard, type DashboardSection } from "./crm/pages/Dashboard";
import { Contacts } from "./crm/pages/Contacts";
import { Deal } from "./crm/pages/Deal";
import { Deals } from "./crm/pages/Deals";
import { Organization } from "./crm/pages/Organization";
import { Organizations } from "./crm/pages/Organizations";
import { Pipeline } from "./crm/pages/Pipeline";
import { useMeta, type DealDetail, type OrganizationDetail } from "./crm/queries";
import { crmSearchGroups } from "./crm/searchGroups";
import { applyTheme, savedTheme } from "./lib/theme";
import { Product } from "./products/pages/Product";
import { Products } from "./products/pages/Products";
import { productsSearchGroups } from "./products/searchGroups";
import { NewQuote, Quote } from "./quotes/pages/Quote";
import { Quotes } from "./quotes/pages/Quotes";
import { DealQuotes, OrganizationQuotes } from "./quotes/panels";

const ICON_SIZE = 17;

// The top bar's sections, area by area. The design reference has icons for the CRM's.
// Products, Bills and Quotes take lucide's, drawn as Icon draws its own. A later area adds its own
export const SECTIONS: Section[] = [
  { to: "/", label: "Dashboard", icon: <Icon name="dashboard" size={ICON_SIZE} /> },
  { to: "/organizations", label: "Organizations", icon: <Icon name="organizations" size={ICON_SIZE} /> },
  { to: "/contacts", label: "Contacts", icon: <Icon name="contacts" size={ICON_SIZE} /> },
  { to: "/deals", label: "Deals", icon: <Icon name="deals" size={ICON_SIZE} /> },
  { to: "/pipeline", label: "Pipeline", icon: <Icon name="pipeline" size={ICON_SIZE} /> },
  {
    to: "/products",
    label: "Products",
    icon: <Package size={ICON_SIZE} strokeWidth={1.75} className="flex-none" aria-hidden="true" />,
  },
  {
    to: "/bills",
    label: "Bills",
    icon: <Receipt size={ICON_SIZE} strokeWidth={1.75} className="flex-none" aria-hidden="true" />,
  },
  {
    to: "/quotes",
    label: "Quotes",
    icon: <FileText size={ICON_SIZE} strokeWidth={1.75} className="flex-none" aria-hidden="true" />,
  },
];

const SEARCH_GROUPS = [...crmSearchGroups, ...productsSearchGroups];

/** An organization's bills. Its Add bill can add a supplier too, so it gets the CRM's form as the Bills pages do. */
function OrganizationBillsPanel({ record }: { record: OrganizationDetail }) {
  return <OrganizationBills record={record} AddSupplier={OrganizationForm} />;
}

// What later areas add to the CRM's pages, such as a deal's quotes, an organization's bills
// or a section of the dashboard. Quotes add a panel to each record page (QT32, QT33). Bills add one
// to an organization's, straight after the page's own (BL19), and the dashboard's Money section (BL20).
const DEAL_PANELS: RecordPanel<DealDetail>[] = [{ name: "quotes", Panel: DealQuotes }];
const ORGANIZATION_PANELS: RecordPanel<OrganizationDetail>[] = [
  { name: "Bills", Panel: OrganizationBillsPanel },
  { name: "quotes", Panel: OrganizationQuotes },
];
const DASHBOARD_SECTIONS: DashboardSection[] = [{ name: "Money", Section: MoneySection }];

function AppShell() {
  useMeta(); // Fetched early, because it never changes and forms need it straight away.
  return <Shell sections={SECTIONS} search={<Search groups={SEARCH_GROUPS} />} />;
}

const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { path: "/", element: <Dashboard sections={DASHBOARD_SECTIONS} /> },
      { path: "/organizations", element: <Organizations /> },
      { path: "/organizations/:id", element: <Organization panels={ORGANIZATION_PANELS} /> },
      { path: "/contacts", element: <Contacts /> },
      { path: "/contacts/:id", element: <Contact /> },
      { path: "/deals", element: <Deals /> },
      { path: "/deals/:id", element: <Deal panels={DEAL_PANELS} /> },
      { path: "/pipeline", element: <Pipeline /> },
      { path: "/products", element: <Products /> },
      { path: "/products/:id", element: <Product /> },
      // The bill form's supplier picker offers to add an organization (F3). Bills can't import
      // the CRM's form for that, so it's handed over here.
      { path: "/bills", element: <Bills AddSupplier={OrganizationForm} /> },
      { path: "/bills/:id", element: <Bill AddSupplier={OrganizationForm} /> },
      { path: "/quotes", element: <Quotes /> },
      { path: "/quotes/new", element: <NewQuote /> },
      { path: "/quotes/:id", element: <Quote /> },
      { path: "/settings", element: <SettingsPage /> },
      { path: "*", element: <MissingRecord word="page" to="/" section="Dashboard" /> },
    ],
  },
]);

export function App() {
  // index.html has already put the saved theme's mode on the page. This keeps System following the device.
  useEffect(() => applyTheme(savedTheme()), []);

  // The router is made once, outside SignedIn, so signing in opens the address the app was opened at.
  // SignedIn gives each session its own query cache.
  return (
    <SignedIn>
      <RouterProvider router={router} />
    </SignedIn>
  );
}

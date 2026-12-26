import { readFile } from "node:fs/promises";
import path from "node:path";
import Dashboard from "../components/Dashboard.jsx";

// Read at build time, so the site can be exported as static files.
async function getCategories() {
  try {
    const file = path.join(process.cwd(), "..", "data", "runs.json");
    const data = JSON.parse(await readFile(file, "utf8"));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export default async function Page() {
  return <Dashboard categories={await getCategories()} />;
}

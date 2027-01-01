// Regenerate notification PNGs and Android vectors from the menu's Material icons.
// Requires ImageMagick (magick) locally; not needed during deployment.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
const icons = {
  announcements: "Campaign",
  orders: "ReceiptLong",
  payments: "Payments",
  deliveries: "LocalShipping",
  plant: "Restaurant",
  inventory: "Warehouse",
  catalog: "Inventory",
  analytics: "Insights",
  days: "CalendarMonth",
  settings: "Settings",
};
mkdirSync("client/public/notifications", { recursive: true });
for (const [module, icon] of Object.entries(icons)) {
  const source = readFileSync(
    `node_modules/@mui/icons-material/${icon}.mjs`,
    "utf8",
  );
  const paths = [...source.matchAll(/d: "([^"]+)"/g)].map((m) => m[1]);
  if (!paths.length) throw Error(`No vector paths for ${icon}`);
  writeFileSync(
    `android/app/src/main/res/drawable/ic_notice_${module}.xml`,
    `<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">${paths.map((d) => `<path android:fillColor="#FFFFFFFF" android:pathData="${d}"/>`).join("")}</vector>\n`,
  );
  for (const badge of [false, true]) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24">${paths.map((d) => `<path fill="${badge ? "#ffffff" : "#16402e"}" d="${d}"/>`).join("")}</svg>`;
    execFileSync(
      "magick",
      [
        "-background",
        "none",
        "svg:-",
        `client/public/notifications/${module}${badge ? "-badge" : ""}.png`,
      ],
      { input: svg },
    );
  }
}

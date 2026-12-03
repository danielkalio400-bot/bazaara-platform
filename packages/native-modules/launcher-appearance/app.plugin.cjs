const { mkdir, writeFile } = require("node:fs/promises");
const { join } = require("node:path");
const { withAndroidManifest } = require("expo/config-plugins");

const shades = { Gold: "#D5A840", Rose: "#F18AAA", Violet: "#A691F0", Teal: "#52C6BE" };
const prefix = ".BazaaraLauncher";
const main = "android.intent.action.MAIN";
const launcher = "android.intent.category.LAUNCHER";
const name = value => ({ $: { "android:name": value } });
const has = (entries, value) => entries?.some(entry => entry.$?.["android:name"] === value);
const isLauncher = entry => has(entry.action, main) && has(entry.category, launcher);

function configureManifest(document) {
  const app = document.manifest.application?.[0];
  const activity = app?.activity?.find(entry => entry.$?.["android:name"] === ".MainActivity");
  if (!activity) throw new Error("Bazaara launcher variants require the Expo .MainActivity.");
  activity["intent-filter"] = (activity["intent-filter"] || []).map(filter => {
    if (!isLauncher(filter)) return filter;
    const categories = filter.category.filter(entry => !has([entry], launcher));
    return categories.length ? { ...filter, category: categories } : null;
  }).filter(Boolean);
  const current = (app["activity-alias"] || []).filter(entry => !entry.$?.["android:name"]?.startsWith(prefix));
  app["activity-alias"] = [...current, ...["Standard", ...Object.keys(shades)].map(variant => ({
    $: {
      "android:name": prefix + variant,
      "android:targetActivity": ".MainActivity",
      "android:exported": "true",
      "android:enabled": variant === "Standard" ? "true" : "false",
      ...(variant === "Standard" ? {} : { "android:icon": "@drawable/bazaara_launcher_" + variant.toLowerCase() }),
    },
    "intent-filter": [{ action: [name(main)], category: [name(launcher)] }],
  }))];
  return document;
}

async function writeDrawables(projectRoot, icon) {
  const folder = join(projectRoot, "app", "src", "main", "res", "drawable");
  await mkdir(folder, { recursive: true });
  const base = /^@[\w:/]+$/.test(icon ?? "") ? icon : "@android:drawable/sym_def_app_icon";
  // Each version reuses the app's own launcher artwork, with a colored seasonal mark.
  for (const [variant, color] of Object.entries(shades)) {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
  <item android:drawable="${base}" />
  <item android:gravity="end|top" android:top="4dp" android:right="4dp" android:width="13dp" android:height="13dp">
    <shape android:shape="oval">
      <solid android:color="${color}" />
      <stroke android:width="1dp" android:color="#FFFFFF" />
    </shape>
  </item>
</layer-list>
`;
    await writeFile(join(folder, "bazaara_launcher_" + variant.toLowerCase() + ".xml"), xml);
  }
}

function plugin(config) {
  return withAndroidManifest(config, async mod => {
    const document = configureManifest(mod.modResults);
    const icon = document.manifest.application[0].$["android:icon"];
    await writeDrawables(mod.modRequest.platformProjectRoot, icon);
    return mod;
  });
}
module.exports = Object.assign(plugin, { configureManifest, writeDrawables });

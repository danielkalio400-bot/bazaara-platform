# Isolated verification harnesses

Keep these tools outside the application dependency tree. Install their pinned dependencies with `npm install --ignore-scripts` in this harness folder, set `BAZAARA_SOURCE_ROOT` to an isolated Bazaara project copy, then run the harnesses using that project's `tsx` import loader. App browser harnesses import TypeScript and therefore require `node --import /absolute/project/node_modules/tsx/dist/loader.mjs <harness>.mjs`. The website and PostgreSQL runner use ordinary Node.

`@sparticuz/chromium` supplies a Linux headless binary used here. To use your own supported browser, set `BROWSER_EXECUTABLE_PATH`. Native Windows/Safari/physical-device verification is separate. The PostgreSQL harness initializes a uniquely named temporary cluster and creates only disposable `drive_test_*` databases. It must never be redirected to application data.

The runner logs each child exit status, including the existing finance-suite policy failures. Inspect every status; the outer process completing does not certify that all children passed. Browser data are isolated API fixtures, not production credentials or live service results.

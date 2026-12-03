const {createRequire} = require('node:module');
const {readFileSync, existsSync} = require('node:fs');
const {resolve} = require('node:path');

function checkDriveBuildDependencies() {
  const root = resolve(__dirname, '../..');
  const lock = JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8'));
  let legacyConsumers = 0;
  for (const [name, item] of Object.entries(lock.packages || {})) {
    if (!(name === 'node_modules/xcode' || name.endsWith('/node_modules/xcode')) || item.version !== '3.0.1') continue;
    const file = resolve(root, name, 'package.json');
    if (!existsSync(file)) continue;
    const consumer = createRequire(file);
    const {version} = JSON.parse(readFileSync(consumer.resolve('uuid/package.json'), 'utf8'));
    if (version !== '11.1.1') throw Error(`xcode 3.0.1 resolves UUID ${version}; reinstall the dependency update to use 11.1.1.`);
    const uuid = consumer('uuid');
    if (!uuid.validate(uuid.v4())) throw Error('The CommonJS UUID v4 API failed.');
    const project = consumer('./').project('dependency-check.pbxproj');
    project.hash = {project: {objects: {}}};
    const ids = new Set();
    for (let i = 0; i < 32; i++) {
      const id = project.generateUuid();
      if (!/^[A-F0-9]{24}$/.test(id) || ids.has(id)) throw Error('Legacy Xcode project identifier generation failed.');
      ids.add(id);
    }
    legacyConsumers++;
  }
  for (const role of ['rider', 'driver']) {
    const app = createRequire(resolve(root, `apps/drive-${role}-mobile/package.json`));
    const expo = createRequire(app.resolve('expo/package.json'));
    const plugins = createRequire(expo.resolve('@expo/config-plugins/package.json'));
    const {version} = JSON.parse(readFileSync(plugins.resolve('xcode/package.json'), 'utf8'));
    if (!version.startsWith('4.')) throw Error(`${role}: SDK 58's expected xcode 4 dependency is missing.`);
    const project = plugins('xcode').project('dependency-check.pbxproj');
    project.hash = {project: {objects: {}}};
    if (!/^[A-F0-9]{24}$/.test(project.generateUuid())) throw Error(`${role}: SDK 58 Xcode identifier generation failed.`);
  }
  console.log(`Build dependencies verified: ${legacyConsumers} installed legacy xcode consumer(s) use UUID 11.1.1; both Drive apps retain xcode 4.`);
}

module.exports = checkDriveBuildDependencies;
if (require.main === module) checkDriveBuildDependencies();

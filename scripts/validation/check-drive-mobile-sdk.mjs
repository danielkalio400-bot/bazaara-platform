import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import checkDriveBuildDependencies from './check-drive-build-dependencies.cjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
for (const role of ['rider', 'driver']) {
  const app = resolve(root, `apps/drive-${role}-mobile`);
  const require = createRequire(resolve(app, 'package.json'));
  const expected = {expo: '58.', react: '19.3.', 'react-native': '0.88.'};
  for (const [name, prefix] of Object.entries(expected)) {
    const {version} = JSON.parse(readFileSync(require.resolve(`${name}/package.json`), 'utf8'));
    if (!version.startsWith(prefix)) throw Error(`${role}: ${name} ${version} is incompatible with this Drive SDK 58 update. Reinstall dependencies.`);
    console.log(`${role}: ${name} ${version}`);
  }
  // Use Expo's installed recommendation table, including when its API is offline.
  const expoPath = require.resolve('expo/package.json');
  const expoRequire = createRequire(expoPath);
  const cliRequire = createRequire(expoRequire.resolve('@expo/cli/package.json'));
  const semver = cliRequire('semver');
  const bundled = JSON.parse(readFileSync(resolve(dirname(expoPath), 'bundledNativeModules.json'), 'utf8'));
  const manifest = JSON.parse(readFileSync(resolve(app, 'package.json'), 'utf8'));
  let checked = 0;
  // Router can autolink these optional native peers even when the app does not
  // import them directly. Validate their installed versions before Gradle runs.
  const nativeDependencies = new Set([...Object.keys(manifest.dependencies),
    'react-native-reanimated', 'react-native-worklets', 'react-native-gesture-handler',
    '@react-native-masked-view/masked-view']);
  for (const name of nativeDependencies) {
    if (!bundled[name]) continue;
    const {version} = JSON.parse(readFileSync(require.resolve(`${name}/package.json`), 'utf8'));
    if (!semver.satisfies(version, bundled[name])) throw Error(`${role}: ${name} ${version}; Expo SDK 58 requires ${bundled[name]}.`);
    checked++;
  }
  console.log(`${role}: ${checked} installed dependencies match Expo SDK 58's bundled version table.`);
}
checkDriveBuildDependencies();

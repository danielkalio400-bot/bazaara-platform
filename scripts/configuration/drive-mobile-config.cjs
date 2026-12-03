// EAS evaluates this before creating a build. Supply real project IDs and deployed origins.
module.exports = function driveConfig(config, role, values = process.env) {
  const release = ['internal', 'production'].includes(values.EAS_BUILD_PROFILE);
  if (release) {
    for (const name of ['EXPO_PUBLIC_API_BASE_URL', 'EXPO_PUBLIC_BAZID_BASE_URL', (role.toUpperCase()==='DRIVER'?'EXPO_PUBLIC_DRIVE_DRIVER_WEB_BASE_URL':'EXPO_PUBLIC_DRIVE_WEB_BASE_URL'), 'EXPO_PUBLIC_PAY_WEB_BASE_URL']) {
      let url; try { url = new URL(values[name]); } catch { throw Error(`${name} must be set to the deployed HTTPS origin`); }
      if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash || /^(localhost|127(?:\.\d+){3}|\[::1\]|0\.0\.0\.0)$/i.test(url.hostname)) throw Error(`${name} must be a deployed HTTPS origin`);
    }
  }
  for (const name of Object.keys(values)) if (/^EXPO_PUBLIC_.*(PRIVATE_KEY|AUTH_TOKEN|SECRET|ENCRYPTION_KEY)/.test(name) && values[name]) throw Error(`Remove private credentials from ${name}`);
  const projectId = values[`BAZAARA_DRIVE_${role.toUpperCase()}_EAS_PROJECT_ID`];
  if ((release || projectId) && !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(projectId ?? '')) throw Error(`Set the actual ${role} EAS project ID before building`);
  return { ...config, extra: { ...config.extra, ...(projectId ? { eas: { projectId } } : {}) } };
};

module.exports = ({ config }) => {
  const androidGoogleMapsApiKey = process.env.COURIER_GOOGLE_MAPS_ANDROID_KEY;
  const iosGoogleMapsApiKey = process.env.COURIER_GOOGLE_MAPS_IOS_KEY;
  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      ["react-native-maps", { androidGoogleMapsApiKey, iosGoogleMapsApiKey }],
    ],
    extra: {
      ...config.extra,
      courierGoogleMaps: {
        android: Boolean(androidGoogleMapsApiKey),
        ios: Boolean(iosGoogleMapsApiKey),
      },
    },
  };
};

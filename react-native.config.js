// Android keeps MapLibre; do not link the Google Maps-backed Android renderer.
module.exports = {
  dependencies: {
    'react-native-maps': { platforms: { android: null } },
  },
};

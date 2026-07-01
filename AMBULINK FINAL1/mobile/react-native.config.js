const { commands } = require('@react-native-community/cli-platform-android');

module.exports = {
  commands,
  project: {
    android: {
      sourceDir: './android',
      appName: 'app',
    },
  },
  // Prevent the CLI scanner from traversing locked build output directories
  dependencies: {},
};

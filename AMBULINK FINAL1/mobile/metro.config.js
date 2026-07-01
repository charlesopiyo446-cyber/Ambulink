const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');
const path = require('path');

const config = {
  watchFolders: [path.resolve(__dirname)],
  resolver: {
    extraNodeModules: {
      // caniuse-lite in node_modules has locked/incomplete dist/unpacker directory
      // on this machine; redirect to a clean installation.
      'caniuse-lite': path.resolve('C:/ambulink-build/caniuse-shim/node_modules/caniuse-lite'),
    },
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);

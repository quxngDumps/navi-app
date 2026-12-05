// Android's pop-up dialogs take their button colour from colorAccent, which otherwise defaults to teal.
const { AndroidConfig, withAndroidStyles } = require('expo/config-plugins');

module.exports = config => withAndroidStyles(config, c => {
  c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, {
    add: true,
    parent: AndroidConfig.Styles.getAppThemeGroup(),
    name: 'colorAccent',
    value: '@color/colorPrimary',
  });
  return c;
});

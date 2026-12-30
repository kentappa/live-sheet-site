const USER_TABS = new Map([
  ['AT', 'AT'],
  ['VJ', 'VJ'],
  ['VD', 'VD'],
  ['AD', 'AD'],
]);

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Test 2 · Sheet viewer')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function readTab(username) {
  const key = typeof username === 'string' ? username.trim().toUpperCase() : '';
  const tab = USER_TABS.get(key);
  if (!tab) return { error: 'Username not recognized.' };

  try {
    const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
    if (!id) throw new Error('Spreadsheet is not configured.');
    const sheet = SpreadsheetApp.openById(id).getSheetByName(tab);
    if (!sheet) throw new Error('Configured tab does not exist.');
    const rows = sheet.getLastRow();
    const columns = sheet.getLastColumn();
    return {
      tab,
      cells: rows && columns
        ? sheet.getRange(1, 1, Math.min(rows, 500), Math.min(columns, 30)).getDisplayValues()
        : [],
      truncated: rows > 500 || columns > 30,
    };
  } catch (error) {
    return { error: 'This sheet is unavailable. Ask the site owner to check the setup.' };
  }
}

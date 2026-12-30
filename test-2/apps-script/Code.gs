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
    const tabRange = `'${tab}'`;
    const metadata = Sheets.Spreadsheets.get(id, {
      ranges: [`${tabRange}!A1`],
      fields: 'sheets(properties(title,gridProperties(rowCount,columnCount)))',
    });
    const grid = metadata.sheets?.find(({ properties }) => properties.title === tab)?.properties.gridProperties;
    if (!grid) throw new Error('Configured tab does not exist.');

    const rows = Math.min(grid.rowCount, 500);
    const columns = Math.min(grid.columnCount, 30);
    const lastColumn = (columns > 26 ? 'A' : '') + String.fromCharCode(65 + (columns - 1) % 26);
    const result = Sheets.Spreadsheets.Values.get(id, `${tabRange}!A1:${lastColumn}${rows}`, {
      valueRenderOption: 'FORMATTED_VALUE',
    });
    return { tab, cells: result.values || [] };
  } catch (error) {
    console.error(error.message);
    return { error: 'This sheet is unavailable. Ask the site owner to check the setup.' };
  }
}

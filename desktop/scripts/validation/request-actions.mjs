export async function renameRequest(page, name) {
  await page.locator('.tree-request.current').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Rename request', exact: true }).click();
  const field = page.getByRole('textbox', { name: 'Request name', exact: true });
  await field.fill(name);
  await field.press('Enter');
}

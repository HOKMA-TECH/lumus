export const states = [
  { name: 'abertura', action: async () => {} },
  { name: 'adicionar-midia', action: async (page) => page.getByRole('button', { name: /Minhas mídias/ }).click() },
  { name: 'biblioteca', action: async (page) => page.getByRole('button', { name: 'Biblioteca' }).click() },
  { name: 'adicionar-addon', action: async (page) => page.getByRole('button', { name: /Addons personalizados/ }).click() }
]

export const viewports = [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 }
]

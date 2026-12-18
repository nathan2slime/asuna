import { expect, open, test } from "nsh/test";

const windowControls = ["Minimizar", "Maximizar", "Fechar"];

for (const platform of ["windows", "linux"] as const) {
  test(`${platform} shows the window controls and can maximize and restore`, async () => {
    const app = await open("../app.tsx", { platform, width: 360 });
    const win = app.window("main");

    expect(app.count("mobile-top-inset")).toBe(0);
    expect(app.count("media-screen")).toBe(1);
    for (const label of windowControls) {
      expect(app.shows(`label:${label}`)).toBe(true);
    }

    await app.press("Maximizar");
    expect(win.state()?.mode).toBe("maximized");
    await app.press("Restaurar");
    expect(win.state()?.mode).toBe("normal");
    expect(app.count("media-screen")).toBe(1);
  });
}

test("android reserves space at the top and omits desktop controls", async () => {
  const app = await open("../app.tsx", { platform: "android", width: 360, height: 800 });

  expect(app.layout("mobile-top-inset")).toMatchObject({ height: 30, hidden: false });
  expect(app.count("media-screen")).toBe(1);
  for (const label of [...windowControls, "Restaurar"]) {
    expect(app.count(`label:${label}`)).toBe(0);
  }
});

import { expect, open, test } from "nsh/test";

const windowControls = ["Minimizar", "Maximizar", "Fechar"];

for (const platform of ["windows", "android"] as const) {
  test(`${platform} restores the theme and follows system changes only in system mode`, async () => {
    const app = await open("../app.tsx", {
      platform,
      width: platform === "android" ? 360 : 1024,
      height: 800,
      colorScheme: "light",
      storage: { appearance: "dark" },
    });
    const background = () => app.viewStyle("app-layout")?.backgroundColor;
    const menu = async () => {
      await app.press("label:Alterar tema");
      await app.waitFor("label:Escuro");
    };

    await menu();
    expect(app.accessibility("label:Escuro")?.checked).toBe("true");
    const dark = background();
    await app.press("label:Claro");
    await app.waitUntil(() => app.storage().appearance === "light" && background() !== dark);
    const light = background();
    await app.setColorScheme("dark");
    expect(background()).toBe(light);

    await menu();
    await app.press("label:Sistema");
    await app.waitUntil(() => app.storage().appearance === "system" && background() === dark);
    await app.setColorScheme("light");
    expect(background()).toBe(light);
  });
}

for (const platform of ["windows", "linux"] as const) {
  test(`${platform} shows the window controls and can maximize and restore`, async () => {
    const app = await open("../app.tsx", { platform, width: 360 });
    const win = app.window("main");

    expect(app.count("mobile-top-inset")).toBe(0);
    expect(app.count("app-tabbar")).toBe(0);
    for (const label of windowControls) {
      expect(app.shows(`label:${label}`)).toBe(true);
    }

    await app.press("Maximizar");
    expect(win.state()?.mode).toBe("maximized");
    await app.press("Restaurar");
    expect(win.state()?.mode).toBe("normal");
  });
}

test("android reserves space at the top and omits desktop controls", async () => {
  const app = await open("../app.tsx", { platform: "android", width: 360, height: 800 });

  expect(app.layout("mobile-top-inset")).toMatchObject({ height: 30, hidden: false });
  expect(app.count("app-sidebar")).toBe(0);
  for (const label of [...windowControls, "Restaurar"]) {
    expect(app.count(`label:${label}`)).toBe(0);
  }
});

for (const platform of ["windows", "linux", "android"] as const) {
  test(`${platform} navigation follows the stack and returns to Overview`, async () => {
    const mobile = platform === "android";
    const app = await open("../app.tsx", { platform, width: mobile ? 360 : 1024, height: 800 });
    const active = (name: string) => {
      const item = app.accessibility(`label:${name}`);
      return mobile ? item?.selected : item?.current === "page";
    };

    expect(app.count(mobile ? "app-tabbar" : "app-sidebar")).toBe(1);
    expect(active("Overview")).toBe(true);
    for (const [label, path] of [
      ["Anime", "/anime"],
      ["Manga", "/manga"],
      ["Media", "/media"],
    ]) {
      await app.press(`label:${label}`);
      await app.waitFor(`id:route:${path}`);
      expect(active(label)).toBe(true);
      expect(active("Overview")).toBe(false);
    }
    expect(app.count("media-screen")).toBe(1);
    await app.press("label:Media");
    await app.back();
    await app.waitFor("id:route:/");
    expect(active("Overview")).toBe(true);
    expect(app.count("media-screen")).toBe(0);
  });
}

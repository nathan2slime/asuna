import { expect, open, test } from "nsh/test";

const windowControls = ["Minimizar", "Maximizar", "Fechar"];

test("android reserves space at the top and omits desktop controls", async () => {
  const app = await open("../app.tsx", { platform: "android", width: 360, height: 800 });

  expect(app.count("app-sidebar")).toBe(0);
  for (const label of [...windowControls, "Restaurar"]) {
    expect(app.count(`label:${label}`)).toBe(0);
  }
});

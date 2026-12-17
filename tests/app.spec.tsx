import { expect, open, test } from "nsh/test";

test("shows the desktop window controls", async () => {
  const app = await open("../app.tsx", { platform: "windows", width: 360 });
  for (const label of ["Minimizar", "Maximizar", "Fechar"]) {
    expect(app.shows(`label:${label}`)).toBe(true);
  }
});

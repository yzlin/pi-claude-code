import { it } from "node:test";
import { pluginFacet } from "@earendil-works/pi-roam/v1/testing";
import { context, PLUGIN } from "./world.ts";

for (const kind of ["server", "worker"] as const) {
  it(`builds the ${kind} part as Roam does`, async () => {
    await pluginFacet(PLUGIN, kind, context);
  });
}

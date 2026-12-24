import { dirname, join } from "node:path";
import { it } from "node:test";
import { pluginFacet } from "@earendil-works/pi-roam/v1/testing";
import { context, REPOSITORY } from "./world.ts";

for (const kind of ["server", "worker"] as const) {
  it(`builds the ${kind} part as Roam does`, async () => {
    await pluginFacet(join(REPOSITORY, "roam"), kind, context, { root: dirname(REPOSITORY) });
  });
}

import {
  bool,
  int,
  method,
  obj,
  opt,
  Server,
  Session,
  SessionId,
  str,
} from "@earendil-works/pi-roam/v1";
import { providerOptions } from "./contract.ts";
import { search } from "./plugin.ts";
// A worker holds Presence while it is running. Only the server can request a
// test, for the settings thing in effect, with a fixed query. No credentials,
// queries or search output go over either of these connections.
export const Presence = search.remote("presence", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({ session: SessionId }),
  state: {},
});
export const Check = search.remote("check", {
  version: 1,
  params: { session: SessionId },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  state: {},
  methods: {
    probe: method(
      obj({ thing: str(), options: providerOptions }),
      obj({ eligible: bool(), success: bool(), ms: int(), reason: opt(str()) }),
    ),
  },
});

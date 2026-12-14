#!/usr/bin/env node
// Operator tool: erases the link between a creator UUID and a Tunnus subject or Canva user id in the
// creator map file on the Pi. Assets keep their UUID, which then points at nobody.
//   node dist/creator-cli.js erase --map <file> (--uuid <uuid> | --sub <tunnus-sub> | --canva-user-id <id>)
import { CreatorMap } from "./store/creator-map.js";

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : undefined;
}

const [command, ...args] = process.argv.slice(2);
const mapPath = flag(args, "--map");
const selector = { uuid: flag(args, "--uuid"), sub: flag(args, "--sub"), canvaUserId: flag(args, "--canva-user-id") };

if (command !== "erase" || !mapPath || !(selector.uuid || selector.sub || selector.canvaUserId)) {
  console.error("usage: creator-cli erase --map <file> (--uuid <uuid> | --sub <tunnus-sub> | --canva-user-id <id>)");
  process.exitCode = 2;
} else {
  const removed = new CreatorMap(mapPath).erase(selector);
  console.log(`removed ${removed} mapping(s)`);
}

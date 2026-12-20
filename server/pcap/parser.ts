// Binary parser for the classic pcap capture format (the format tcpdump/Wireshark
// write by default). Deliberately hand-written rather than pulled from an npm
// package: the format is small and stable, and the maintained options either
// require native libpcap bindings or haven't been touched in years.
//
// Format reference: global header (24 bytes) + a sequence of
// [record header (16 bytes)][packet bytes] entries. See the tcpdump
// "pcap-savefile" man page for the authoritative layout.
//
// pcapng (a different, block-structured format with its own magic number)
// is explicitly out of scope for now; files in that format are rejected
// with a clear error rather than silently misparsed.

const MAGIC_MICRO_LE = 0xa1b2c3d4;
const MAGIC_NANO_LE = 0xa1b23c4d;
const MAGIC_MICRO_BE = 0xd4c3b2a1;
const MAGIC_NANO_BE = 0x4d3cb2a1;
const PCAPNG_MAGIC = 0x0a0d0d0a;

const GLOBAL_HEADER_LEN = 24;
const RECORD_HEADER_LEN = 16;

export type PacketProtocol = "TCP" | "UDP" | "ICMP" | "IPv6" | "ARP" | "Other";

export interface ParsedPacket {
  index: number;
  timestampMs: number;
  capturedLength: number;
  originalLength: number;
  protocol: PacketProtocol;
  srcPort: number | null;
  dstPort: number | null;
}

export interface ParsedPcap {
  linkType: number;
  packets: ParsedPacket[];
}

export function parsePcap(buffer: Buffer): ParsedPcap {
  if (buffer.length < GLOBAL_HEADER_LEN) {
    throw new Error("File is too small to be a valid pcap capture");
  }

  const magicLE = buffer.readUInt32LE(0);

  if (magicLE === PCAPNG_MAGIC || buffer.readUInt32BE(0) === PCAPNG_MAGIC) {
    throw new Error(
      "This file is pcapng format, which isn't supported yet. Re-save/export it as a classic .pcap capture."
    );
  }

  let littleEndian: boolean;
  let nanosecondPrecision: boolean;

  if (magicLE === MAGIC_MICRO_LE) {
    littleEndian = true;
    nanosecondPrecision = false;
  } else if (magicLE === MAGIC_NANO_LE) {
    littleEndian = true;
    nanosecondPrecision = true;
  } else if (magicLE === MAGIC_MICRO_BE) {
    littleEndian = false;
    nanosecondPrecision = false;
  } else if (magicLE === MAGIC_NANO_BE) {
    littleEndian = false;
    nanosecondPrecision = true;
  } else {
    throw new Error("Unrecognized file format: not a classic pcap capture");
  }

  const linkType = readU32(buffer, 20, littleEndian);

  const packets: ParsedPacket[] = [];
  let offset = GLOBAL_HEADER_LEN;
  let index = 0;

  while (offset + RECORD_HEADER_LEN <= buffer.length) {
    const tsSec = readU32(buffer, offset, littleEndian);
    const tsFrac = readU32(buffer, offset + 4, littleEndian);
    const capturedLength = readU32(buffer, offset + 8, littleEndian);
    const originalLength = readU32(buffer, offset + 12, littleEndian);
    offset += RECORD_HEADER_LEN;

    if (offset + capturedLength > buffer.length) {
      // Truncated capture: stop at the last complete packet rather than
      // reading past the end of the file.
      break;
    }

    const packetData = buffer.subarray(offset, offset + capturedLength);
    offset += capturedLength;

    const timestampMs =
      tsSec * 1000 + (nanosecondPrecision ? tsFrac / 1_000_000 : tsFrac / 1000);

    const { protocol, srcPort, dstPort } = identifyProtocol(packetData, linkType);

    packets.push({
      index: index++,
      timestampMs,
      capturedLength,
      originalLength,
      protocol,
      srcPort,
      dstPort,
    });
  }

  return { linkType, packets };
}

function readU32(buf: Buffer, offset: number, littleEndian: boolean): number {
  return littleEndian ? buf.readUInt32LE(offset) : buf.readUInt32BE(offset);
}

interface L3L4Result {
  protocol: PacketProtocol;
  srcPort: number | null;
  dstPort: number | null;
}

const UNKNOWN: L3L4Result = { protocol: "Other", srcPort: null, dstPort: null };

// LINKTYPE_ETHERNET, LINKTYPE_RAW, LINKTYPE_NULL — the link layers real-world
// captures overwhelmingly use. Anything else is reported as "Other" rather
// than guessed at.
function identifyProtocol(data: Buffer, linkType: number): L3L4Result {
  try {
    let etherType: number | null;
    let l3Offset: number;

    if (linkType === 1) {
      // Ethernet: 6 bytes dest MAC, 6 bytes src MAC, 2 bytes EtherType.
      if (data.length < 14) return UNKNOWN;
      etherType = data.readUInt16BE(12);
      l3Offset = 14;
    } else if (linkType === 101) {
      // Raw IP, no link-layer header at all.
      if (data.length < 1) return UNKNOWN;
      etherType = data[0] >> 4 === 6 ? 0x86dd : 0x0800;
      l3Offset = 0;
    } else if (linkType === 0) {
      // BSD loopback (DLT_NULL): 4-byte address-family header.
      if (data.length < 4) return UNKNOWN;
      const family = data.readUInt32LE(0);
      etherType = family === 2 ? 0x0800 : family === 24 || family === 28 || family === 30 ? 0x86dd : null;
      l3Offset = 4;
    } else {
      return UNKNOWN;
    }

    if (etherType === 0x0806) return { protocol: "ARP", srcPort: null, dstPort: null };

    if (etherType === 0x0800) {
      if (data.length < l3Offset + 20) return UNKNOWN;
      const ihl = (data[l3Offset] & 0x0f) * 4;
      const ipProtocol = data[l3Offset + 9];
      return resolveL4(ipProtocol, data, l3Offset + ihl);
    }

    if (etherType === 0x86dd) {
      if (data.length < l3Offset + 40) return { protocol: "IPv6", srcPort: null, dstPort: null };
      const nextHeader = data[l3Offset + 6];
      const l4 = resolveL4(nextHeader, data, l3Offset + 40);
      return l4.protocol === "Other" ? { protocol: "IPv6", srcPort: null, dstPort: null } : l4;
    }

    return UNKNOWN;
  } catch {
    return UNKNOWN;
  }
}

function resolveL4(ipProtocolNumber: number, data: Buffer, l4Offset: number): L3L4Result {
  if (ipProtocolNumber === 6 || ipProtocolNumber === 17) {
    if (data.length >= l4Offset + 4) {
      return {
        protocol: ipProtocolNumber === 6 ? "TCP" : "UDP",
        srcPort: data.readUInt16BE(l4Offset),
        dstPort: data.readUInt16BE(l4Offset + 2),
      };
    }
    return UNKNOWN;
  }
  if (ipProtocolNumber === 1 || ipProtocolNumber === 58) {
    return { protocol: "ICMP", srcPort: null, dstPort: null };
  }
  return UNKNOWN;
}

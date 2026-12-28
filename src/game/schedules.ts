import type { AirportId } from './types';

export interface RealFlightEntry {
  airline: string;
  inbound: string;
  outbound: string;
  origin: string;
}

// Curated real-world (and authentic carrier-pattern) scheduled inbound/outbound flight pairs per hub
export const REAL_SCHEDULES: Record<AirportId, RealFlightEntry[]> = {
  INN: [
    { airline: 'OS', inbound: 'OS 901', outbound: 'OS 902', origin: 'VIE' },
    { airline: 'OS', inbound: 'OS 903', outbound: 'OS 904', origin: 'VIE' },
    { airline: 'OS', inbound: 'OS 905', outbound: 'OS 906', origin: 'VIE' },
    { airline: 'LH', inbound: 'LH 1204', outbound: 'LH 1205', origin: 'FRA' },
    { airline: 'LH', inbound: 'LH 1206', outbound: 'LH 1207', origin: 'FRA' },
    { airline: 'LH', inbound: 'LH 2324', outbound: 'LH 2325', origin: 'MUC' },
    { airline: 'U2', inbound: 'U2 8695', outbound: 'U2 8696', origin: 'LGW' },
    { airline: 'U2', inbound: 'U2 8697', outbound: 'U2 8698', origin: 'LGW' },
    { airline: 'U2', inbound: 'U2 2875', outbound: 'U2 2876', origin: 'BRS' },
    { airline: 'HV', inbound: 'HV 6601', outbound: 'HV 6602', origin: 'AMS' },
    { airline: 'HV', inbound: 'HV 6605', outbound: 'HV 6606', origin: 'AMS' },
    { airline: 'HV', inbound: 'HV 6609', outbound: 'HV 6610', origin: 'AMS' },
    { airline: 'HV', inbound: 'HV 5721', outbound: 'HV 5722', origin: 'RTM' },
    { airline: 'BA', inbound: 'BA 685', outbound: 'BA 686', origin: 'LHR' },
    { airline: 'BA', inbound: 'BA 687', outbound: 'BA 688', origin: 'LHR' },
    { airline: 'KL', inbound: 'KL 1903', outbound: 'KL 1904', origin: 'AMS' },
    { airline: 'LX', inbound: 'LX 1592', outbound: 'LX 1593', origin: 'ZRH' },
    { airline: 'NJ', inbound: 'NJ 412', outbound: 'NJ 413', origin: 'GVA' },
    { airline: 'NJ', inbound: 'NJ 721', outbound: 'NJ 722', origin: 'ZRH' },
    { airline: 'D0', inbound: 'D0 718', outbound: 'D0 719', origin: 'LEJ' },
  ],
  SMV: [
    { airline: 'NJ', inbound: 'NJ 108', outbound: 'NJ 109', origin: 'GVA' },
    { airline: 'NJ', inbound: 'NJ 214', outbound: 'NJ 215', origin: 'ZRH' },
    { airline: 'NJ', inbound: 'NJ 340', outbound: 'NJ 341', origin: 'MXP' },
    { airline: 'LX', inbound: 'LX 2802', outbound: 'LX 2803', origin: 'ZRH' },
    { airline: 'LX', inbound: 'LX 2806', outbound: 'LX 2807', origin: 'GVA' },
    { airline: 'OS', inbound: 'OS 981', outbound: 'OS 982', origin: 'VIE' },
    { airline: 'LH', inbound: 'LH 1280', outbound: 'LH 1281', origin: 'MUC' },
  ],
  ZRH: [
    { airline: 'LX', inbound: 'LX 15', outbound: 'LX 14', origin: 'JFK' },
    { airline: 'LX', inbound: 'LX 17', outbound: 'LX 16', origin: 'JFK' },
    { airline: 'LX', inbound: 'LX 243', outbound: 'LX 242', origin: 'DXB' },
    { airline: 'LX', inbound: 'LX 725', outbound: 'LX 724', origin: 'AMS' },
    { airline: 'LX', inbound: 'LX 317', outbound: 'LX 316', origin: 'LHR' },
    { airline: 'LX', inbound: 'LX 1575', outbound: 'LX 1574', origin: 'VIE' },
    { airline: 'EK', inbound: 'EK 87', outbound: 'EK 88', origin: 'DXB' },
    { airline: 'EK', inbound: 'EK 85', outbound: 'EK 86', origin: 'DXB' },
    { airline: 'OS', inbound: 'OS 561', outbound: 'OS 562', origin: 'VIE' },
    { airline: 'OS', inbound: 'OS 565', outbound: 'OS 566', origin: 'VIE' },
    { airline: 'LH', inbound: 'LH 1186', outbound: 'LH 1187', origin: 'FRA' },
    { airline: 'LH', inbound: 'LH 1190', outbound: 'LH 1191', origin: 'FRA' },
    { airline: 'LH', inbound: 'LH 2366', outbound: 'LH 2367', origin: 'MUC' },
    { airline: 'KL', inbound: 'KL 1953', outbound: 'KL 1954', origin: 'AMS' },
    { airline: 'KL', inbound: 'KL 1957', outbound: 'KL 1958', origin: 'AMS' },
    { airline: 'BA', inbound: 'BA 710', outbound: 'BA 711', origin: 'LHR' },
    { airline: 'BA', inbound: 'BA 714', outbound: 'BA 715', origin: 'LHR' },
    { airline: 'DL', inbound: 'DL 66', outbound: 'DL 67', origin: 'JFK' },
    { airline: 'UA', inbound: 'UA 134', outbound: 'UA 135', origin: 'EWR' },
    { airline: 'U2', inbound: 'U2 2145', outbound: 'U2 2146', origin: 'LGW' },
    { airline: 'D0', inbound: 'D0 442', outbound: 'D0 443', origin: 'LEJ' },
  ],
  AMS: [
    { airline: 'KL', inbound: 'KL 642', outbound: 'KL 641', origin: 'JFK' },
    { airline: 'KL', inbound: 'KL 644', outbound: 'KL 643', origin: 'JFK' },
    { airline: 'KL', inbound: 'KL 428', outbound: 'KL 427', origin: 'DXB' },
    { airline: 'KL', inbound: 'KL 1008', outbound: 'KL 1007', origin: 'LHR' },
    { airline: 'KL', inbound: 'KL 1954', outbound: 'KL 1953', origin: 'ZRH' },
    { airline: 'EK', inbound: 'EK 147', outbound: 'EK 148', origin: 'DXB' },
    { airline: 'EK', inbound: 'EK 149', outbound: 'EK 150', origin: 'DXB' },
    { airline: 'DL', inbound: 'DL 46', outbound: 'DL 47', origin: 'JFK' },
    { airline: 'DL', inbound: 'DL 72', outbound: 'DL 73', origin: 'ATL' },
    { airline: 'UA', inbound: 'UA 70', outbound: 'UA 71', origin: 'EWR' },
    { airline: 'HV', inbound: 'HV 6602', outbound: 'HV 6601', origin: 'INN' },
    { airline: 'HV', inbound: 'HV 5356', outbound: 'HV 5355', origin: 'BCN' },
    { airline: 'BA', inbound: 'BA 428', outbound: 'BA 429', origin: 'LHR' },
    { airline: 'BA', inbound: 'BA 430', outbound: 'BA 431', origin: 'LHR' },
    { airline: 'LH', inbound: 'LH 986', outbound: 'LH 987', origin: 'FRA' },
    { airline: 'LH', inbound: 'LH 992', outbound: 'LH 993', origin: 'FRA' },
    { airline: 'OS', inbound: 'OS 371', outbound: 'OS 372', origin: 'VIE' },
    { airline: 'LX', inbound: 'LX 724', outbound: 'LX 725', origin: 'ZRH' },
    { airline: 'U2', inbound: 'U2 8871', outbound: 'U2 8872', origin: 'LGW' },
    { airline: 'D0', inbound: 'D0 512', outbound: 'D0 513', origin: 'LEJ' },
  ],
  JFK: [
    { airline: 'DL', inbound: 'DL 1', outbound: 'DL 2', origin: 'LHR' },
    { airline: 'DL', inbound: 'DL 47', outbound: 'DL 46', origin: 'AMS' },
    { airline: 'DL', inbound: 'DL 67', outbound: 'DL 66', origin: 'ZRH' },
    { airline: 'DL', inbound: 'DL 107', outbound: 'DL 106', origin: 'FRA' },
    { airline: 'EK', inbound: 'EK 201', outbound: 'EK 202', origin: 'DXB' },
    { airline: 'EK', inbound: 'EK 203', outbound: 'EK 204', origin: 'DXB' },
    { airline: 'LH', inbound: 'LH 400', outbound: 'LH 401', origin: 'FRA' },
    { airline: 'LH', inbound: 'LH 404', outbound: 'LH 405', origin: 'FRA' },
    { airline: 'BA', inbound: 'BA 117', outbound: 'BA 112', origin: 'LHR' },
    { airline: 'BA', inbound: 'BA 175', outbound: 'BA 174', origin: 'LHR' },
    { airline: 'KL', inbound: 'KL 641', outbound: 'KL 642', origin: 'AMS' },
    { airline: 'KL', inbound: 'KL 643', outbound: 'KL 644', origin: 'AMS' },
    { airline: 'LX', inbound: 'LX 14', outbound: 'LX 15', origin: 'ZRH' },
    { airline: 'LX', inbound: 'LX 16', outbound: 'LX 17', origin: 'ZRH' },
    { airline: 'OS', inbound: 'OS 87', outbound: 'OS 88', origin: 'VIE' },
    { airline: 'UA', inbound: 'UA 920', outbound: 'UA 921', origin: 'LHR' },
    { airline: 'D0', inbound: 'D0 218', outbound: 'D0 219', origin: 'LEJ' },
  ],
  DXB: [
    { airline: 'EK', inbound: 'EK 2', outbound: 'EK 1', origin: 'LHR' },
    { airline: 'EK', inbound: 'EK 88', outbound: 'EK 87', origin: 'ZRH' },
    { airline: 'EK', inbound: 'EK 148', outbound: 'EK 147', origin: 'AMS' },
    { airline: 'EK', inbound: 'EK 202', outbound: 'EK 201', origin: 'JFK' },
    { airline: 'EK', inbound: 'EK 46', outbound: 'EK 45', origin: 'FRA' },
    { airline: 'EK', inbound: 'EK 128', outbound: 'EK 127', origin: 'VIE' },
    { airline: 'LH', inbound: 'LH 630', outbound: 'LH 631', origin: 'FRA' },
    { airline: 'BA', inbound: 'BA 107', outbound: 'BA 106', origin: 'LHR' },
    { airline: 'BA', inbound: 'BA 109', outbound: 'BA 108', origin: 'LHR' },
    { airline: 'LX', inbound: 'LX 242', outbound: 'LX 243', origin: 'ZRH' },
    { airline: 'KL', inbound: 'KL 427', outbound: 'KL 428', origin: 'AMS' },
    { airline: 'UA', inbound: 'UA 164', outbound: 'UA 163', origin: 'EWR' },
    { airline: 'DL', inbound: 'DL 8', outbound: 'DL 9', origin: 'JFK' },
    { airline: 'OS', inbound: 'OS 839', outbound: 'OS 840', origin: 'VIE' },
    { airline: 'D0', inbound: 'D0 904', outbound: 'D0 905', origin: 'LEJ' },
  ],
};

let fallbackSeq = 1;

export function pickRealFlightSchedule(
  airportId: AirportId,
  airlineIata: string,
  activeFlightNumbers: Set<string>,
  fallbackOrigins: string[]
): RealFlightEntry {
  const list = REAL_SCHEDULES[airportId] ?? [];
  const matching = list.filter((e) => e.airline === airlineIata);

  if (matching.length > 0) {
    // Prefer an unused real scheduled pair so two OS 901 flights aren't in the air at once
    const unused = matching.filter(
      (e) => !activeFlightNumbers.has(e.inbound) && !activeFlightNumbers.has(e.outbound)
    );
    if (unused.length > 0) {
      return unused[Math.floor(Math.random() * unused.length)];
    }
    // If all scheduled slots for this carrier are busy, reuse a real pair cleanly with a different suffix
    const pick = matching[Math.floor(Math.random() * matching.length)];
    return {
      airline: airlineIata,
      inbound: `${pick.inbound}A`,
      outbound: `${pick.outbound}A`,
      origin: pick.origin,
    };
  }

  // Fallback for airlines without a direct slot listed at this hub (keeps odd/even convention)
  const origin = fallbackOrigins[Math.floor(Math.random() * fallbackOrigins.length)] ?? 'FRA';
  const baseNum = 110 + ((fallbackSeq++ * 2) % 860);
  return {
    airline: airlineIata,
    inbound: `${airlineIata} ${baseNum + 1}`,
    outbound: `${airlineIata} ${baseNum + 2}`,
    origin,
  };
}

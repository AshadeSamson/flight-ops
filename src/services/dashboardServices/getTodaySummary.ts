
import { prisma } from "../../config/prisma";
import buildOperationsMetrics from "../../lib/buildOperationsMetrics";
import { getLagosDateRange } from "../../utils/lagosDate";

const DOMESTIC_TYPE = "D";
const REGIONAL_TYPE = "I";

export default async function getTodaySummary() {
  const { startOfDay, endOfDay } = getLagosDateRange();

  const whereDate = {
    gte: startOfDay,
    lt: endOfDay,
  };

  // -----------------------------------
  // CURRENT DAILY BOARD
  // -----------------------------------

  const schedules =
    await prisma.dailyFlightSchedule.findMany({
      where: {
        date: whereDate,
      },
    });

  const operations =
    await prisma.flightOperation.findMany({
      where: {
        date: whereDate,
      },

      include: {
        aircraft: true,
        bay: true,
        airport: true,
      },
    });

  // -----------------------------------
  // AIRLINE LOOKUP
  // -----------------------------------

  const airlineCodes = [
    ...new Set(
      schedules
        .map((s) => s.airlineCode)
        .filter(Boolean)
    ),
  ] as string[];

  const airlines =
    await prisma.airline.findMany({
      where: {
        code: {
          in: airlineCodes,
        },
      },
    });

  const airlineMap = new Map(
    airlines.map((airline) => [
      airline.code,
      airline,
    ])
  );

  // -----------------------------------
  // OPERATION LOOKUP
  // -----------------------------------

  const operationMap = new Map(
    operations.map((op) => [
      `${op.flightNumber}-${op.movementType}`,
      op,
    ])
  );

  const currentRows = schedules.map(
    (flight) => {
      const operation =
        operationMap.get(
          `${flight.flightNumber}-${flight.movementType}`
        );

      const airline =
        flight.airlineCode
          ? airlineMap.get(flight.airlineCode)
          : null;

      return {
        flightNumber:
          flight.flightNumber,

        movementType:
          flight.movementType,

        type:
          flight.type ?? operation?.type ?? null,

        airportName:
          flight.airportName,

        scheduledTime:
          flight.scheduledTime,

        actualTime:
          operation?.actualTime ||
          null,

        aircraftReg:
          operation?.aircraft
            ?.registrationNumber ||
          null,

        bayName:
          operation?.bay?.name ||
          null,

        soulsOnBoard:
          operation?.soulsOnBoard ||
          0,

        airlineCode:
          flight.airlineCode,

        airlineName:
          airline?.name || null,

        delayStatus:
          operation?.delayStatus ||
          "PENDING",
      };
    }
  );

  // -----------------------------------
  // ARCHIVE BOARD
  // -----------------------------------

  const archivedOperations =
    await prisma.archivedDailyOperation.findMany();

  const archiveAirlineCodes = [
    ...new Set(
      archivedOperations
        .map((row) => row.airlineCode)
        .filter(Boolean)
    ),
  ] as string[];

  const archiveAirlines =
    await prisma.airline.findMany({
      where: {
        code: {
          in: archiveAirlineCodes,
        },
      },
    });

  const archiveAirlineMap = new Map(
    archiveAirlines.map((airline) => [
      airline.code,
      airline,
    ])
  );

  const archiveRows =
    archivedOperations.map((row) => {
      const airline =
        row.airlineCode
          ? archiveAirlineMap.get(row.airlineCode)
          : null;

      return {
        ...row,

        airlineName:
          airline?.name || null,
      };
    });

  // -----------------------------------
  // SEPARATE DOMESTIC & REGIONAL
  // -----------------------------------

  const domesticCurrentRows =
    currentRows.filter(
      (row) => row.type === DOMESTIC_TYPE
    );

  const regionalCurrentRows =
    currentRows.filter(
      (row) => row.type === REGIONAL_TYPE
    );

  const domesticArchiveRows =
    archiveRows.filter(
      (row) => row.type === DOMESTIC_TYPE
    );

  const regionalArchiveRows =
    archiveRows.filter(
      (row) => row.type === REGIONAL_TYPE
    );

  // -----------------------------------
  // BUILD METRICS
  // -----------------------------------

  const domesticCurrentDay =
    buildOperationsMetrics(
      domesticCurrentRows
    );

  const domesticArchiveDay =
    buildOperationsMetrics(
      domesticArchiveRows
    );

  const regionalCurrentDay =
    buildOperationsMetrics(
      regionalCurrentRows
    );

  const regionalArchiveDay =
    buildOperationsMetrics(
      regionalArchiveRows
    );

  // -----------------------------------
  // RESPONSE
  // -----------------------------------

  return {
    domestic: {
      currentDay: domesticCurrentDay,
      archiveDay: domesticArchiveDay,
    },

    regional: {
      currentDay: regionalCurrentDay,
      archiveDay: regionalArchiveDay,
    },
  };
}

import { TableClient } from '@azure/data-tables';

/**
 * One table, one partition per team. Row keys sort so that a sync reads everything except photos
 * in a single query:
 *   a_team, b_<memberId> (member with their last position), z_<memberId> (photo)
 *   c_<id>: a meeting point (see meetups.js)
 *   y_<memberId>: where to send push messages, never read by a sync (see push.js)
 * A ski trip also has e_<date>, read only with the trip (see trips.js).
 * A team that got a new invite code has one more partition: <code>/a_team with `alias`, the team's id.
 * A safety watch for family is a single row, w_<id>/a_watch (see watch.js).
 */
export class TableStore {
  constructor(client) {
    this.client = client;
  }

  static fromEnv(env, credential) {
    const table = env.TEAM_TABLE || 'teams';
    if (env.TEAM_TABLE_CONNECTION) {
      return new TableStore(
        TableClient.fromConnectionString(env.TEAM_TABLE_CONNECTION, table, { allowInsecureConnection: true }),
      );
    }
    return new TableStore(
      new TableClient(`https://${env.TEAM_STORAGE_ACCOUNT}.table.core.windows.net`, table, credential()),
    );
  }

  /** Team and members of one team. Codes are validated before they get here. */
  async readTeam(code) {
    const rows = [];
    const filter = `PartitionKey eq '${code}' and RowKey lt 'd'`;
    for await (const row of this.client.listEntities({ queryOptions: { filter } })) rows.push(row);
    return rows;
  }

  /** The planned days of a trip. */
  async readDays(code) {
    const rows = [];
    const filter = `PartitionKey eq '${code}' and RowKey ge 'e_' and RowKey lt 'f'`;
    for await (const row of this.client.listEntities({ queryOptions: { filter } })) rows.push(row);
    return rows;
  }

  async get(code, rowKey) {
    try {
      return await this.client.getEntity(code, rowKey);
    } catch (e) {
      if (e.statusCode === 404) return null;
      throw e;
    }
  }

  /** Returns false when the row already exists. */
  async insert(row) {
    try {
      await this.client.createEntity(row);
      return true;
    } catch (e) {
      if (e.statusCode === 409) return false;
      throw e;
    }
  }

  async put(row) {
    await this.client.upsertEntity(row, 'Replace');
  }

  /**
   * Changes some fields of a row; with an etag, only if the row is still that version.
   * Returns false when it is not, or is gone, so nothing is revived.
   */
  async merge(row, etag = '*') {
    try {
      await this.client.updateEntity(row, 'Merge', { etag });
      return true;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 412) return false;
      throw e;
    }
  }

  /** Writes the whole row if it is still the version that was read. Returns false when it changed or is gone. */
  async replace(row, etag) {
    try {
      await this.client.updateEntity(row, 'Replace', { etag });
      return true;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 412) return false;
      throw e;
    }
  }

  /** With an etag, only if the row is still that version. Returns false when it is not, or is gone. */
  async remove(code, rowKey, etag = '*') {
    try {
      await this.client.deleteEntity(code, rowKey, { etag });
      return true;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 412) return false;
      throw e;
    }
  }

  async removeTeam(code) {
    const keys = [];
    const queryOptions = { filter: `PartitionKey eq '${code}'`, select: ['partitionKey', 'rowKey'] };
    for await (const row of this.client.listEntities({ queryOptions })) keys.push(row.rowKey);
    // The team row goes last: until then a half-finished delete can be retried.
    keys.sort().reverse();
    for (const key of keys) await this.remove(code, key);
  }

  /** Every row, without the photos themselves. */
  async *all() {
    const select = ['partitionKey', 'rowKey', 'alias', 'code', 'activeAt', 'joinedAt', 'seenAt', 'at', 'expiresAt', 'tripEnd'];
    yield* this.client.listEntities({ queryOptions: { select } });
  }
}

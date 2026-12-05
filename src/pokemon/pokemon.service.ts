import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { RowDataPacket, OkPacket } from 'mysql2';

// Joined with types and trainers so the frontend gets readable names
// as well as the ids.
const SELECT_POKEMON = `
  SELECT p.pokemon_id, p.pokemon_name, p.level,
         p.type_id, t.type_name,
         p.trainer_id, tr.trainer_name
  FROM pokemon p
  JOIN types t ON t.type_id = p.type_id
  JOIN trainers tr ON tr.trainer_id = p.trainer_id
`;

@Injectable()
export class PokemonService {
  constructor(private db: DatabaseService) {}

  private pool = () => this.db.getPool();

  // pokemon_id is AUTO_INCREMENT in the schema, so the database generates it.
  async createPokemon(
    pokemon_name: string,
    level: number,
    type_id: number,
    trainer_id: number,
  ) {
    if (!pokemon_name?.trim() || type_id == null || trainer_id == null) {
      throw new BadRequestException(
        'pokemon_name, type_id and trainer_id are required',
      );
    }

    const lvl = Number(level ?? 1);
    if (!Number.isInteger(lvl) || lvl < 1) {
      throw new BadRequestException('level must be a whole number, 1 or higher');
    }

    try {
      const [result] = await this.pool().execute<OkPacket>(
        `INSERT INTO pokemon (pokemon_name, level, type_id, trainer_id)
         VALUES (?, ?, ?, ?)`,
        [pokemon_name.trim(), lvl, type_id, trainer_id],
      );
      return this.findById(result.insertId);
    } catch (err: any) {
      this.handleDbError(err);
    }
  }

  async findById(pokemon_id: number) {
    const [rows] = await this.pool().execute<RowDataPacket[]>(
      `${SELECT_POKEMON} WHERE p.pokemon_id = ?`,
      [pokemon_id],
    );
    if (!rows[0]) throw new NotFoundException(`Pokemon ${pokemon_id} not found`);
    return rows[0];
  }

  async getAll() {
    const [rows] = await this.pool().execute<RowDataPacket[]>(
      `${SELECT_POKEMON} ORDER BY p.pokemon_id`,
    );
    return rows;
  }

  async updatePokemon(
    pokemon_id: number,
    partial: {
      pokemon_name?: string;
      level?: number;
      type_id?: number;
      trainer_id?: number;
    },
  ) {
    const fields: string[] = [];
    const values: any[] = [];

    if (partial.pokemon_name?.trim()) {
      fields.push('pokemon_name = ?');
      values.push(partial.pokemon_name.trim());
    }

    if (partial.level !== undefined) {
      const lvl = Number(partial.level);
      if (!Number.isInteger(lvl) || lvl < 1) {
        throw new BadRequestException('level must be a whole number, 1 or higher');
      }
      fields.push('level = ?');
      values.push(lvl);
    }

    if (partial.type_id !== undefined) {
      fields.push('type_id = ?');
      values.push(partial.type_id);
    }

    if (partial.trainer_id !== undefined) {
      fields.push('trainer_id = ?');
      values.push(partial.trainer_id);
    }

    if (fields.length === 0) return this.findById(pokemon_id);

    values.push(pokemon_id);

    try {
      await this.pool().execute(
        `UPDATE pokemon SET ${fields.join(', ')} WHERE pokemon_id = ?`,
        values,
      );
    } catch (err: any) {
      this.handleDbError(err);
    }

    // Throws 404 if the Pokémon does not exist.
    return this.findById(pokemon_id);
  }

  async deletePokemon(pokemon_id: number) {
    const [res] = await this.pool().execute<OkPacket>(
      'DELETE FROM pokemon WHERE pokemon_id = ?',
      [pokemon_id],
    );
    if (res.affectedRows === 0) {
      throw new NotFoundException(`Pokemon ${pokemon_id} not found`);
    }
    return { deleted: true };
  }

  private handleDbError(err: any): never {
    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
      throw new BadRequestException('type_id or trainer_id does not exist');
    }
    throw err;
  }
}

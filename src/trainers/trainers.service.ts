import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { RowDataPacket, OkPacket } from 'mysql2';

@Injectable()
export class TrainersService {
  constructor(private db: DatabaseService) {}

  private pool = () => this.db.getPool();

  // trainer_id is AUTO_INCREMENT in the schema, so the database generates it.
  async createTrainer(trainer_name: string, region: string, badge_count = 0) {
    if (!trainer_name?.trim() || !region?.trim()) {
      throw new BadRequestException('trainer_name and region are required');
    }

    const badges = Number(badge_count ?? 0);
    if (!Number.isInteger(badges) || badges < 0) {
      throw new BadRequestException('badge_count must be a whole number, 0 or higher');
    }

    const [result] = await this.pool().execute<OkPacket>(
      'INSERT INTO trainers (trainer_name, region, badge_count) VALUES (?, ?, ?)',
      [trainer_name.trim(), region.trim(), badges],
    );

    return {
      trainer_id: result.insertId,
      trainer_name: trainer_name.trim(),
      region: region.trim(),
      badge_count: badges,
    };
  }

  async findByTrainer(trainer_name: string) {
    const [rows] = await this.pool().execute<RowDataPacket[]>(
      'SELECT trainer_id, trainer_name, region, badge_count FROM trainers WHERE trainer_name = ?',
      [trainer_name],
    );
    return rows[0];
  }

  async findByTrainerId(trainer_id: number) {
    const [rows] = await this.pool().execute<RowDataPacket[]>(
      'SELECT trainer_id, trainer_name, region, badge_count FROM trainers WHERE trainer_id = ?',
      [trainer_id],
    );
    if (!rows[0]) throw new NotFoundException(`Trainer ${trainer_id} not found`);
    return rows[0];
  }

  async getAll() {
    const [rows] = await this.pool().execute<RowDataPacket[]>(
      'SELECT trainer_id, trainer_name, region, badge_count FROM trainers',
    );
    return rows;
  }

  async updateTrainer(
    id: number,
    partial: { trainer_name?: string; region?: string; badge_count?: number },
  ) {
    const fields: string[] = [];
    const values: any[] = [];

    if (partial.trainer_name) {
      fields.push('trainer_name = ?');
      values.push(partial.trainer_name);
    }

    if (partial.region) {
      fields.push('region = ?');
      values.push(partial.region);
    }

    if (partial.badge_count !== undefined) {
      fields.push('badge_count = ?');
      values.push(partial.badge_count);
    }

    if (fields.length === 0) return this.findByTrainerId(id);

    values.push(id);

    await this.pool().execute(
      `UPDATE trainers SET ${fields.join(', ')} WHERE trainer_id = ?`,
      values,
    );

    // Throws 404 if the trainer does not exist.
    return this.findByTrainerId(id);
  }

  async deleteTrainer(id: number) {
    try {
      const [res] = await this.pool().execute<OkPacket>(
        'DELETE FROM trainers WHERE trainer_id = ?',
        [id],
      );
      if (res.affectedRows === 0) {
        throw new NotFoundException(`Trainer ${id} not found`);
      }
      return { deleted: true };
    } catch (err: any) {
      if (err instanceof NotFoundException) throw err;
      if (err.code === 'ER_ROW_IS_REFERENCED_2') {
        throw new ConflictException(
          'This trainer still has Pokémon or battles. Remove those first.',
        );
      }
      throw err;
    }
  }
}

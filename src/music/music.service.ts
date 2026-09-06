import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { MusicTrack } from './schemas/music-track.schema';

@Injectable()
export class MusicService {
  constructor(@InjectModel(MusicTrack.name) private readonly musicModel: Model<MusicTrack>) {}

  async importTracks(tracks: Record<string, unknown>[]) {
    const created = await this.musicModel.insertMany(tracks, { ordered: false });
    return { imported: created.length, tracks: created };
  }

  findAll() {
    return this.musicModel.find({ active: true, commercialSafe: true }).sort({ createdAt: -1 }).exec();
  }

  findByVibe(vibe: string) {
    return this.musicModel
      .find({ active: true, commercialSafe: true, vibes: vibe })
      .sort({ createdAt: -1 })
      .exec();
  }

  findBest(product: string, vibe: string) {
    return this.musicModel
      .findOne({
        active: true,
        commercialSafe: true,
        $or: [{ vibes: vibe }, { productTags: product }],
      })
      .sort({ createdAt: -1 })
      .exec();
  }

  disable(id: string) {
    return this.musicModel.findByIdAndUpdate(id, { active: false }, { new: true }).exec();
  }
}

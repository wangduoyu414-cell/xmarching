import COS from 'cos-nodejs-sdk-v5';
import { Env } from '../config/env';
import { TrtcApi, TrtcApiError } from './trtc-api';
import { trtcSigner } from './trtc-live';

export const recordingRobot = (sessionId: string) => 'rec_' + sessionId;
export class TrtcRecording {
  private readonly api: TrtcApi;
  private readonly cos: COS;
  constructor(private readonly env: Env) {
    this.api = new TrtcApi(env);
    this.cos = new COS({
      SecretId: env.get('TRTC_COS_SECRET_ID'),
      SecretKey: env.get('TRTC_COS_SECRET_KEY'),
      Protocol: 'https:',
    });
  }
  async start(sessionId: string, hosts: string[]) {
    if (
      !hosts.length ||
      hosts.length > 24 ||
      hosts.some((h) => !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(h))
    )
      throw new TrtcApiError('INVALID_RECORDING_HOSTS');
    const robot = recordingRobot(sessionId),
      signer = trtcSigner(this.env);
    const result = await this.api.call('CreateCloudRecording', {
      RoomId: sessionId,
      RoomIdType: 0,
      UserId: robot,
      UserSig: signer.genUserSig(robot, 86400),
      PrivateMapKey: signer.genPrivateMapKeyWithStringRoomID(robot, 86400, sessionId, 170),
      RecordParams: {
        RecordMode: 2,
        StreamType: 0,
        OutputFormat: 3,
        MaxIdleTime: 120,
        MaxMediaFileDuration: 60,
        SubscribeStreamUserIds: { SubscribeAudioUserIds: hosts, SubscribeVideoUserIds: hosts },
      },
      MixLayoutParams: { MixLayoutMode: 3 },
      StorageParams: {
        CloudStorage: {
          Vendor: 0,
          Region: this.env.get('TRTC_COS_REGION'),
          Bucket: this.env.get('TRTC_COS_BUCKET'),
          AccessKey: this.env.get('TRTC_COS_SECRET_ID'),
          SecretKey: this.env.get('TRTC_COS_SECRET_KEY'),
          FileNamePrefix: ['live', sessionId],
        },
      },
    });
    if (typeof result.TaskId !== 'string' || !/^[A-Za-z0-9_+=.-]{1,200}$/.test(result.TaskId))
      throw new TrtcApiError('UPSTREAM_UNAVAILABLE');
    return result.TaskId;
  }
  async stop(taskId: string) {
    try {
      await this.api.call('DeleteCloudRecording', { TaskId: taskId });
    } catch (error) {
      if (error instanceof TrtcApiError && error.code === 'ResourceNotFound') return;
      throw error;
    }
  }
  sourceUrl(storageKey: string): string {
    return this.cos.getObjectUrl({
      Bucket: this.env.get('TRTC_COS_BUCKET'),
      Region: this.env.get('TRTC_COS_REGION'),
      Key: storageKey,
      Sign: true,
      Expires: 3600,
    });
  }
}

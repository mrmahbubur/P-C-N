import 'dotenv/config';
import path from 'path';
import {
  validateAndNormalizeVapidSubject,
  isValidVapidKeyFormat,
  verifyVapidKeyPairMatch,
  checkVapidContract,
} from '../vapid';

function main() {
  const rawSubject = (process.env.VAPID_SUBJECT || '').trim();
  if (rawSubject) {
    const subjectCheck = validateAndNormalizeVapidSubject(rawSubject);
    if (!subjectCheck.valid) {
      console.error('[VAPID CI Check] Invalid VAPID_SUBJECT:', subjectCheck.reason);
      process.exit(1);
    }
  }

  const pub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const priv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  if ((pub && !priv) || (!pub && priv)) {
    console.error(
      '[VAPID CI Check] Both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must be configured together.'
    );
    process.exit(1);
  }

  if (
    pub &&
    (!isValidVapidKeyFormat(pub, 'public') ||
      !isValidVapidKeyFormat(priv, 'private') ||
      !verifyVapidKeyPairMatch(pub, priv))
  ) {
    console.error(
      '[VAPID CI Check] VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY failed P-256 format or keypair pairing validation.'
    );
    process.exit(1);
  }

  const report = checkVapidContract(path.resolve(process.cwd(), 'data/vapid.json'));
  if (!report.valid || report.status === 'unhealthy') {
    console.error('[VAPID CI Check] Contract verification failed:', report.error || report);
    process.exit(1);
  }

  console.log(
    JSON.stringify({
      status: report.status,
      valid: report.valid,
      subjectType: report.subjectType,
      subjectSource: report.subjectSource,
      keySource: report.keySource,
      publicKeyPrefix: report.publicKeyPrefix,
      warnings: report.warnings,
    })
  );
}

main();

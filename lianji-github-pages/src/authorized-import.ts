import {DEFAULT_PROFILE_ID} from './profiles';
import {readRecords} from './storage';

// Public deployments start empty; personal backups are imported by their owner.
export function applyAuthorizedImport(profileId=DEFAULT_PROFILE_ID){
 return {records:readRecords(profileId),applied:false,added:0,updated:0,skipped:0};
}

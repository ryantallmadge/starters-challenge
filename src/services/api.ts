import axios from 'axios';
import { auth } from './firebase';
import { functionsUrl as API_URL } from './environment';

async function contestRequest(url: string, userId: string) {
  const user = auth.currentUser;
  if (!user || user.uid !== userId) throw new Error('Please sign in to continue.');
  const token = await user.getIdToken();
  return axios.get(url, { headers: { Authorization: `Bearer ${token}` } });
}

export async function createUser(displayName: string, email: string, uid: string) {
  const params = new URLSearchParams({ display_name: displayName, email, id: uid });
  return contestRequest(`${API_URL}/createUserUrl?${params.toString()}`, uid);
}

export async function makePick(userId: string, pick: string, token: string, contestId?: string) {
  const params = new URLSearchParams({ userId, pick, token });
  if (contestId) params.set('contestId', contestId);
  return contestRequest(`${API_URL}/makePick?${params.toString()}`, userId);
}

export async function joinPublicContest(userId: string, slateId?: string) {
  const params = new URLSearchParams({ userId });
  if (slateId) params.set('slateId', slateId);
  return contestRequest(`${API_URL}/joinPublicContest?${params.toString()}`, userId);
}

export async function sendInviteChallenge(
  userId: string,
  opponentId: string,
  wager: string,
  slateId?: string,
  slateName?: string
) {
  const params = new URLSearchParams({ userId, oppenentId: opponentId, wager });
  if (slateId) params.set('slateId', slateId);
  if (slateName) params.set('slateName', slateName);
  return contestRequest(`${API_URL}/inviteChallenge?${params.toString()}`, userId);
}

export async function updateInviteChallenge(userId: string, opponentId: string, action: string) {
  return contestRequest(
    `${API_URL}/updateChallenge?userId=${userId}&oppenentId=${opponentId}&action=${action}`, userId
  );
}

export async function addChat(userId: string, messageText: string, contestId?: string) {
  const params = new URLSearchParams({ userId, message: messageText });
  if (contestId) params.set('contestId', contestId);
  return axios.get(`${API_URL}/addChat?${params.toString()}`);
}

export async function searchUsers(displayName: string) {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const params = new URLSearchParams({ display_name: displayName, userId: uid });
  const { data } = await contestRequest(`${API_URL}/searchUsers?${params.toString()}`, uid);
  return data.data;
}

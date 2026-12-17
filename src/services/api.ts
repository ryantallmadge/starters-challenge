import axios from 'axios';
import { auth } from './firebase';

async function contestRequest(url: string, userId: string) {
  const user = auth.currentUser;
  if (!user || user.uid !== userId) throw new Error('Please sign in to continue.');
  const token = await user.getIdToken();
  return axios.get(url, { headers: { Authorization: `Bearer ${token}` } });
}

const API_URL = __DEV__
  ? 'http://localhost:5001/starters-challenge/us-central1'
  : 'https://us-central1-starters-challenge.cloudfunctions.net';

export async function createUser(displayName: string, email: string, uid: string) {
  return axios.get(`${API_URL}/createUserUrl`, {
    params: { display_name: displayName, email, id: uid },
    timeout: 10000,
  });
}

export async function makePick(userId: string, pick: string, token: string, contestId?: string) {
  const params = new URLSearchParams({ userId, pick, token });
  if (contestId) params.set('contestId', contestId);
  return axios.get(`${API_URL}/makePick?${params.toString()}`);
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
  const { data } = await axios.get(
    `${API_URL}/searchUsers?display_name=${displayName}`
  );
  return data.data;
}

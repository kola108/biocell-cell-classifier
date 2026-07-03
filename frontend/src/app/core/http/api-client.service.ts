import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import type {
  AlbumListResponse,
  AlbumTest,
  AlbumTestResponse,
  AuthUser,
  Condition,
  ConversationsResponse,
  CorrectionResponse,
  CytomorphologyParam,
  CytomorphologyParamsResponse,
  DiagnoseResponse,
  DiagnosesResponse,
  HealthResponse,
  ImageUpload,
  LimitsResponse,
  LoginResponse,
  MessageResponse,
  MessagesResponse,
  NuclearAnalyzeResponse,
  PredictResultsResponse,
  PhysiologyEdge,
  ProbeReport,
  Questionnaire,
  System,
  Role,
  SaveResponse,
  TeachResponse,
  UserResponse,
  UsersListResponse,
  CreditLedgerResponse,
} from './api.types';

/**
 * The single place that talks HTTP to the API. Stateless: the base URL is passed
 * by the caller (stores read it from ConfigStore). The bearer token is attached
 * centrally by authInterceptor, so methods here don't deal with auth.
 *
 * Methods return Promises (RxJS is converted away here with firstValueFrom) so
 * stores use plain async/await — no Observables in business logic.
 */
@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);

  login(base: string, username: string, password: string): Promise<LoginResponse> {
    return firstValueFrom(this.http.post<LoginResponse>(`${base}/auth/login`, { username, password }));
  }

  health(base: string): Promise<HealthResponse> {
    return firstValueFrom(this.http.get<HealthResponse>(`${base}/health`));
  }

  limits(base: string): Promise<LimitsResponse> {
    return firstValueFrom(this.http.get<LimitsResponse>(`${base}/limits`));
  }

  teach(base: string, images: File[], label: string): Promise<TeachResponse> {
    const body = this.imageForm(images);
    body.append('label', label);
    return firstValueFrom(this.http.post<TeachResponse>(`${base}/teach`, body));
  }

  predict(base: string, images: File[]): Promise<PredictResultsResponse> {
    return firstValueFrom(this.http.post<PredictResultsResponse>(`${base}/predict`, this.imageForm(images)));
  }

  saveModel(base: string): Promise<SaveResponse> {
    return firstValueFrom(this.http.post<SaveResponse>(`${base}/model/save`, {}));
  }

  // --- Album (tests = grouped images + title + description) ---
  createTest(base: string, images: ImageUpload[], title: string, description: string, system: System): Promise<AlbumTestResponse> {
    const body = this.magForm(images);
    body.append('title', title);
    body.append('description', description);
    body.append('system', system);
    return firstValueFrom(this.http.post<AlbumTestResponse>(`${base}/album`, body));
  }

  listTests(base: string, owner?: string): Promise<AlbumListResponse> {
    const url = owner ? `${base}/album?owner=${encodeURIComponent(owner)}` : `${base}/album`;
    return firstValueFrom(this.http.get<AlbumListResponse>(url));
  }

  /** Fetched as a blob (via HttpClient so the interceptor attaches the token). */
  testImage(base: string, testId: string, imageId: string): Promise<Blob> {
    return firstValueFrom(this.http.get(`${base}/album/${testId}/images/${imageId}`, { responseType: 'blob' }));
  }

  updateTest(base: string, testId: string, patch: { title?: string; description?: string; system?: System }): Promise<AlbumTestResponse> {
    return firstValueFrom(this.http.patch<AlbumTestResponse>(`${base}/album/${testId}`, patch));
  }

  addTestImages(base: string, testId: string, images: ImageUpload[]): Promise<AlbumTestResponse> {
    return firstValueFrom(this.http.post<AlbumTestResponse>(`${base}/album/${testId}/images`, this.magForm(images)));
  }

  /** Admin: set one image's verdict (good / bad / unmarked). */
  markImage(base: string, testId: string, imageId: string, acceptable: boolean | null): Promise<AlbumTestResponse> {
    return firstValueFrom(this.http.patch<AlbumTestResponse>(`${base}/album/${testId}/images/${imageId}/mark`, { acceptable }));
  }

  /** Admin: teach the model from one image (under its magnification × verdict). */
  teachImage(base: string, testId: string, imageId: string): Promise<AlbumTestResponse> {
    return firstValueFrom(this.http.post<AlbumTestResponse>(`${base}/album/${testId}/images/${imageId}/teach`, {}));
  }

  /** Phase 2: diagnose a verified probe against the diagnostic conditions. */
  diagnose(base: string, testId: string): Promise<DiagnoseResponse> {
    return firstValueFrom(this.http.post<DiagnoseResponse>(`${base}/album/${testId}/diagnose`, {}));
  }

  /** Admin: teach the diagnosis model that this probe's good images = `condition`. */
  teachDiagnosis(base: string, testId: string, condition: Condition): Promise<{ ok: boolean; condition: string; taught: number }> {
    return firstValueFrom(this.http.post<{ ok: boolean; condition: string; taught: number }>(`${base}/album/${testId}/diagnose/teach`, { condition }));
  }

  /** Admin: save the diagnosis equalizer (teaches the model when the probe is verified good). */
  setDiagnoses(base: string, testId: string, diagnoses: Record<string, number>): Promise<DiagnosesResponse> {
    return firstValueFrom(this.http.patch<DiagnosesResponse>(`${base}/album/${testId}/diagnoses`, { diagnoses }));
  }

  // --- Phase 3: Cells Nuclear Activity ---
  /** Add a pair of picked frames (left = max-left, right = max-right). */
  addNuclearPair(base: string, testId: string, left: File, right: File): Promise<AlbumTestResponse> {
    const body = new FormData();
    body.append('images', left);
    body.append('images', right);
    return firstValueFrom(this.http.post<AlbumTestResponse>(`${base}/album/${testId}/nuclear-pairs`, body));
  }

  removeNuclearPair(base: string, testId: string, pairId: string): Promise<AlbumTestResponse> {
    return firstValueFrom(this.http.delete<AlbumTestResponse>(`${base}/album/${testId}/nuclear-pairs/${pairId}`));
  }

  /** A nuclear frame's bytes (via HttpClient so the interceptor attaches the token). */
  nuclearImage(base: string, testId: string, imageId: string): Promise<Blob> {
    return firstValueFrom(this.http.get(`${base}/album/${testId}/nuclear-images/${imageId}`, { responseType: 'blob' }));
  }

  /** Analyze all of the probe's pairs (charges non-admins). */
  analyzeNuclear(base: string, testId: string): Promise<NuclearAnalyzeResponse> {
    return firstValueFrom(this.http.post<NuclearAnalyzeResponse>(`${base}/album/${testId}/nuclear/analyze`, {}));
  }

  /** Admin: teach the nuclear model from this probe's frames, weighted by active/passive. */
  teachNuclear(base: string, testId: string, values: Record<string, number>): Promise<{ ok: boolean; taught: number; classes: string[]; test: AlbumTest }> {
    return firstValueFrom(this.http.post<{ ok: boolean; taught: number; classes: string[]; test: AlbumTest }>(`${base}/album/${testId}/nuclear/teach`, { values }));
  }

  /** Save the probe's patient questionnaire. */
  setQuestionnaire(base: string, testId: string, questionnaire: Questionnaire): Promise<AlbumTestResponse> {
    return firstValueFrom(this.http.put<AlbumTestResponse>(`${base}/album/${testId}/questionnaire`, questionnaire));
  }

  saveReport(base: string, testId: string, report: ProbeReport): Promise<AlbumTestResponse> {
    return firstValueFrom(this.http.put<AlbumTestResponse>(`${base}/album/${testId}/report`, report));
  }

  /** Run the models (diagnose + nuclear), charge the report fee, and persist the computed report. */
  generateReport(base: string, testId: string): Promise<AlbumTestResponse> {
    return firstValueFrom(this.http.post<AlbumTestResponse>(`${base}/album/${testId}/report/generate`, {}));
  }

  /** §4E: standalone Claude narrative from the probe's live diagnosis/nuclear/questionnaire data (admin-only for now). */
  aiAnalyze(base: string, testId: string): Promise<AlbumTestResponse> {
    return firstValueFrom(this.http.post<AlbumTestResponse>(`${base}/album/${testId}/ai-analyze`, {}));
  }

  // --- Physiology dependencies (admin-only global config) ---
  getPhysiology(base: string): Promise<{ edges: PhysiologyEdge[] }> {
    return firstValueFrom(this.http.get<{ edges: PhysiologyEdge[] }>(`${base}/physiology`));
  }

  savePhysiology(base: string, edges: PhysiologyEdge[]): Promise<{ edges: PhysiologyEdge[] }> {
    return firstValueFrom(this.http.put<{ edges: PhysiologyEdge[] }>(`${base}/physiology`, { edges }));
  }

  // --- Cytomorphology reference parameters (admin-only §4E etalons) ---
  listCytomorphologyParams(base: string): Promise<CytomorphologyParamsResponse> {
    return firstValueFrom(this.http.get<CytomorphologyParamsResponse>(`${base}/cytomorphology-params`));
  }

  addCytomorphologyParam(base: string, name: string, description: string, image: File): Promise<{ param: CytomorphologyParam }> {
    const body = new FormData();
    body.append('name', name);
    body.append('description', description);
    body.append('images', image);
    return firstValueFrom(this.http.post<{ param: CytomorphologyParam }>(`${base}/cytomorphology-params`, body));
  }

  /** Edit any subset of a saved parameter — omitted fields keep their current value. */
  updateCytomorphologyParam(base: string, id: string, patch: { name?: string; description?: string; image?: File }): Promise<{ param: CytomorphologyParam }> {
    const body = new FormData();
    if (patch.name !== undefined) {
      body.append('name', patch.name);
    }
    if (patch.description !== undefined) {
      body.append('description', patch.description);
    }
    if (patch.image) {
      body.append('images', patch.image);
    }
    return firstValueFrom(this.http.patch<{ param: CytomorphologyParam }>(`${base}/cytomorphology-params/${id}`, body));
  }

  removeCytomorphologyParam(base: string, id: string): Promise<{ ok: boolean }> {
    return firstValueFrom(this.http.delete<{ ok: boolean }>(`${base}/cytomorphology-params/${id}`));
  }

  /** A parameter's reference image, as a blob (token attached by the interceptor). */
  cytomorphologyParamImage(base: string, id: string): Promise<Blob> {
    return firstValueFrom(this.http.get(`${base}/cytomorphology-params/${id}/image`, { responseType: 'blob' }));
  }

  /** Admin: save the probe's specialist notes (display-only). */
  setNotes(base: string, testId: string, notes: string): Promise<AlbumTestResponse> {
    return firstValueFrom(this.http.patch<AlbumTestResponse>(`${base}/album/${testId}/notes`, { notes }));
  }

  removeTestImage(base: string, testId: string, imageId: string): Promise<AlbumTestResponse> {
    return firstValueFrom(this.http.delete<AlbumTestResponse>(`${base}/album/${testId}/images/${imageId}`));
  }

  deleteTest(base: string, testId: string): Promise<{ ok: boolean }> {
    return firstValueFrom(this.http.delete<{ ok: boolean }>(`${base}/album/${testId}`));
  }

  // --- User administration (admin) ---
  listUsers(base: string): Promise<UsersListResponse> {
    return firstValueFrom(this.http.get<UsersListResponse>(`${base}/users`));
  }

  creditLedger(base: string, username?: string): Promise<CreditLedgerResponse> {
    const query = username ? `?username=${encodeURIComponent(username)}` : '';
    return firstValueFrom(this.http.get<CreditLedgerResponse>(`${base}/credits/ledger${query}`));
  }

  createUser(base: string, username: string, password: string, role: Role): Promise<UserResponse> {
    return firstValueFrom(this.http.post<UserResponse>(`${base}/users`, { username, password, role }));
  }

  updateUser(
    base: string,
    username: string,
    patch: { password?: string; role?: Role; credits?: number },
  ): Promise<UserResponse> {
    return firstValueFrom(this.http.patch<UserResponse>(`${base}/users/${encodeURIComponent(username)}`, patch));
  }

  /** Current user (fresh — reflects admin credit changes since login). */
  me(base: string): Promise<{ user: AuthUser }> {
    return firstValueFrom(this.http.get<{ user: AuthUser }>(`${base}/auth/me`));
  }

  deleteUser(base: string, username: string): Promise<{ ok: boolean }> {
    return firstValueFrom(this.http.delete<{ ok: boolean }>(`${base}/users/${encodeURIComponent(username)}`));
  }

  analyzeTest(base: string, testId: string): Promise<PredictResultsResponse> {
    return firstValueFrom(this.http.post<PredictResultsResponse>(`${base}/album/${testId}/analyze`, {}));
  }

  /** Admin correction: re-teach one image under the chosen class label. */
  correctPrediction(base: string, testId: string, imageId: string, label: string): Promise<CorrectionResponse> {
    return firstValueFrom(
      this.http.post<CorrectionResponse>(`${base}/album/${testId}/images/${imageId}/correct`, { label }),
    );
  }

  // --- Communication (admin ↔ user chat + permission requests) ---
  /** Admin overview of all conversations. */
  listConversations(base: string): Promise<ConversationsResponse> {
    return firstValueFrom(this.http.get<ConversationsResponse>(`${base}/conversations`));
  }

  /** A conversation's messages. User → own (omit `user`); admin → pass the target user. */
  listMessages(base: string, user?: string): Promise<MessagesResponse> {
    const url = user ? `${base}/messages?user=${encodeURIComponent(user)}` : `${base}/messages`;
    return firstValueFrom(this.http.get<MessagesResponse>(url));
  }

  /** Send a message (+ optional image). Admins pass the target `user`; users omit it. */
  sendMessage(base: string, body: string, user?: string, image?: File): Promise<MessageResponse> {
    const form = new FormData();
    form.append('body', body);
    if (user) {
      form.append('user', user);
    }
    if (image) {
      form.append('images', image);
    }
    return firstValueFrom(this.http.post<MessageResponse>(`${base}/messages`, form));
  }

  /** A message's image attachment, as a blob (token attached by the interceptor). */
  messageImage(base: string, messageId: string): Promise<Blob> {
    return firstValueFrom(this.http.get(`${base}/messages/${messageId}/image`, { responseType: 'blob' }));
  }

  /** User asks the admin to allow diagnosis on a probe despite its verdict. */
  requestPermission(base: string, testId: string): Promise<MessageResponse> {
    return firstValueFrom(this.http.post<MessageResponse>(`${base}/permission-requests`, { testId }));
  }

  /** Admin approves/denies a permission request (approval unlocks diagnosis). */
  resolveRequest(base: string, requestId: string, approve: boolean): Promise<MessageResponse> {
    return firstValueFrom(this.http.post<MessageResponse>(`${base}/permission-requests/${requestId}/resolve`, { approve }));
  }

  private imageForm(images: File[]): FormData {
    const body = new FormData();
    for (const image of images) {
      body.append('images', image);
    }
    return body;
  }

  /** Multipart with each image's magnification + verdict appended in the same order. */
  private magForm(images: ImageUpload[]): FormData {
    const body = new FormData();
    for (const { file, magnification, acceptable } of images) {
      body.append('images', file);
      body.append('magnifications', magnification);
      body.append('acceptables', acceptable === true ? 'good' : acceptable === false ? 'bad' : 'unmarked');
    }
    return body;
  }
}

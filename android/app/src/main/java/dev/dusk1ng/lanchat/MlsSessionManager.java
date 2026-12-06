package dev.dusk1ng.lanchat;

import android.content.Context;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.Closeable;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Coordinates Android MLS group & DM text E2EE ({@code e2ee-group-text-v1} and
 * {@code e2ee-dm-text-v1}) on top of the shared Rust {@link MlsCryptoBridge} and
 * AndroidKeyStore-backed {@link MlsKeyStore}.
 */
final class MlsSessionManager implements Closeable {
    static final String MLS_PROTOCOL = "mls-v1";
    static final String MLS_TEXT_ALG = "mls-text-v1";
    private static final String DM_GROUP_PREFIX = "lan-chat-dm/";
    static final String UNDECRYPTABLE_PLACEHOLDER = "[加密消息 · 当前设备无此历史密钥]";
    static final String FILE_HELPER_TITLE = "我的设备 · 文件传输助手";

    private final Context appContext;
    private final String leafIdentity;
    private final String accountCode;
    private final MlsKeyStore.KeyProvider keyProvider;
    private final MlsCryptoBridge.Backend backend;
    private final Map<String, String> decryptedCache = new HashMap<>();
    private final Map<String, String> acceptedWelcomes = new HashMap<>();
    private long handle;
    private boolean closed;

    private MlsSessionManager(Context appContext, String leafIdentity, long handle,
                              MlsKeyStore.KeyProvider keyProvider, MlsCryptoBridge.Backend backend) {
        this.appContext = appContext.getApplicationContext();
        this.leafIdentity = leafIdentity.toLowerCase(Locale.ROOT);
        this.accountCode = accountOf(this.leafIdentity);
        this.handle = handle;
        this.keyProvider = keyProvider;
        this.backend = backend;
    }

    static MlsSessionManager open(Context context, String userCode, String deviceTag)
            throws GeneralSecurityException, IOException {
        String leaf = buildLeafIdentity(userCode, deviceTag);
        MlsKeyStore.LoadResult loaded = MlsKeyStore.loadOrReset(context, leaf);
        return new MlsSessionManager(context, leaf, loaded.handle(), null, MlsCryptoBridge.defaultBackend());
    }

    static MlsSessionManager open(Context context, String leafIdentity, MlsKeyStore.KeyProvider keys,
                                  MlsCryptoBridge.Backend backend) throws GeneralSecurityException, IOException {
        MlsKeyStore.LoadResult loaded = MlsKeyStore.loadOrReset(context, leafIdentity, keys, backend);
        return new MlsSessionManager(context, leafIdentity, loaded.handle(), keys, backend);
    }

    static String buildLeafIdentity(String userCode, String deviceTag) {
        String base = userCode.trim().toLowerCase(Locale.ROOT);
        if (deviceTag == null || deviceTag.trim().isEmpty()) {
            return base;
        }
        String sanitized = deviceTag.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_-]", "");
        if (sanitized.isEmpty()) return base;
        if (sanitized.length() > 16) sanitized = sanitized.substring(0, 16);
        return base + "#and-" + sanitized;
    }

    static String accountOf(String memberId) {
        if (memberId == null) return "";
        int hash = memberId.indexOf('#');
        return (hash >= 0 ? memberId.substring(0, hash) : memberId).toLowerCase(Locale.ROOT);
    }

    /** The other account of a DM group id; null for a self DM, a non-DM id, or an id without this account. */
    private String dmPeerAccount(String groupId) {
        if (!groupId.startsWith(DM_GROUP_PREFIX)) return null;
        String[] accounts = groupId.substring(DM_GROUP_PREFIX.length()).split(":", 2);
        if (accounts.length != 2 || accounts[0].equals(accounts[1])) return null;
        if (accounts[0].equals(accountCode)) return accounts[1];
        if (accounts[1].equals(accountCode)) return accounts[0];
        return null;
    }

    /** The {@code {leaf, keyPackage}} entries of a key package fetch reply whose leaf belongs to {@code account}. */
    private static List<String[]> accountKeyPackages(JSONObject reply, String account) {
        List<String[]> entries = new ArrayList<>();
        JSONArray users = reply.optJSONArray("users");
        if (users == null) return entries;
        for (int i = 0; i < users.length(); i++) {
            String entry = users.optString(i, "");
            int sp = entry.indexOf(' ');
            if (sp <= 0 || sp + 1 >= entry.length()) continue;
            String leaf = entry.substring(0, sp);
            if (accountOf(leaf).equalsIgnoreCase(account)) entries.add(new String[]{leaf, entry.substring(sp + 1)});
        }
        return entries;
    }

    private JSONObject fetchKeyPackage(RecoveryBackupClient.Transport transport, String scope, String groupId,
                                       String target) throws IOException, JSONException {
        return transport.request(ChatConnection.packet("mls.key_package.fetch")
                .put("protocol_version", MLS_PROTOCOL)
                .put("room", scope)
                .put("group_id", groupId)
                .put("target_user_code", target));
    }

    static String onlineGroupId(String groupId) {
        return "lan-chat-group/" + groupId;
    }

    static String roomGroupId(String roomName) {
        return "lan-chat-room/" + sha256Hex(roomName.getBytes(StandardCharsets.UTF_8));
    }

    static String dmGroupId(String first, String second) {
        String a = accountOf(first);
        String b = accountOf(second);
        return a.compareTo(b) <= 0 ? DM_GROUP_PREFIX + a + ":" + b : DM_GROUP_PREFIX + b + ":" + a;
    }

    /**
     * Resolves whether a peer is an AI Bot using the formal protocol {@code is_bot} flag first;
     * falls back to legacy heuristic only when talking to a pre-bot-platform server.
     */
    static boolean isBotPeer(Boolean formalIsBot, boolean botPlatformSupported, String userCode, String displayName) {
        if (formalIsBot != null) return formalIsBot;
        if (botPlatformSupported) return false;
        return isBotPeer(userCode, displayName);
    }

    static boolean isBotPeer(String userCode, String displayName) {
        String code = userCode == null ? "" : userCode.trim().toLowerCase(Locale.ROOT);
        if (code.startsWith("bot")) return true;
        String name = displayName == null ? "" : displayName;
        if (name.contains("机器人")) return true;
        for (String token : name.toLowerCase(Locale.ROOT).split("[^a-z0-9]+")) {
            if ("ai".equals(token) || "bot".equals(token)) return true;
        }
        return false;
    }

    String leafIdentity() {
        return leafIdentity;
    }

    String accountCode() {
        return accountCode;
    }

    private String actorField() {
        return leafIdentity.contains("#") ? leafIdentity : "";
    }

    synchronized JSONObject buildPublishKeyPackagePacket() throws IOException, JSONException {
        ensureOpen();
        byte[] kp = backend.keyPackage(handle);
        persistQuietly();
        JSONObject pkt = ChatConnection.packet("mls.key_package.publish")
                .put("protocol_version", MLS_PROTOCOL)
                .put("key_package", Base64.encodeToString(kp, Base64.NO_WRAP));
        if (!actorField().isEmpty()) pkt.put("user_code", actorField());
        return pkt;
    }

    static final class FollowUp {
        final JSONObject acceptPacket;
        final JSONObject republishPacket;
        final JSONObject syncPacket;
        final String rejoinGroupId;
        final String rejoinRoom;
        final String rejoinTarget;

        FollowUp(JSONObject acceptPacket, JSONObject republishPacket, JSONObject syncPacket,
                 String rejoinGroupId, String rejoinRoom, String rejoinTarget) {
            this.acceptPacket = acceptPacket;
            this.republishPacket = republishPacket;
            this.syncPacket = syncPacket;
            this.rejoinGroupId = rejoinGroupId;
            this.rejoinRoom = rejoinRoom;
            this.rejoinTarget = rejoinTarget;
        }
    }

    void handleMlsEvent(JSONObject packet, RecoveryBackupClient.Transport transport)
            throws IOException, JSONException {
        FollowUp followUp = applyIncomingMlsFrameSync(packet);
        if (followUp != null) {
            dispatchFollowUp(followUp, transport);
        }
    }

    FollowUp applyIncomingMlsFrameSync(JSONObject packet) throws IOException, JSONException {
        String type = packet.optString("type", "");
        String groupId = packet.optString("group_id", "");
        if (groupId.isEmpty()) return null;

        return switch (type) {
            case "mls.group.welcome" -> applyWelcomeSync(packet);
            case "mls.group.proposal" -> applyProposalOrCommitSync(groupId, packet, false);
            case "mls.group.commit" -> applyProposalOrCommitSync(groupId, packet, true);
            case "mls.group.rejoin_request" -> applyRejoinRequestSync(packet);
            default -> null;
        };
    }

    void dispatchFollowUp(FollowUp followUp, RecoveryBackupClient.Transport transport)
            throws IOException, JSONException {
        if (followUp == null || transport == null) return;
        if (followUp.acceptPacket != null) {
            transport.request(followUp.acceptPacket);
        }
        if (followUp.republishPacket != null) {
            transport.request(followUp.republishPacket);
        }
        if (followUp.syncPacket != null) {
            transport.request(followUp.syncPacket);
        }
        if (followUp.rejoinTarget != null && !followUp.rejoinTarget.isEmpty()) {
            boolean alreadyInRoster = currentMembers(followUp.rejoinGroupId)
                    .contains(followUp.rejoinTarget.toLowerCase(Locale.ROOT));
            if (alreadyInRoster) {
                try {
                    commitRemoveMember(transport, followUp.rejoinRoom, followUp.rejoinGroupId, followUp.rejoinTarget);
                } catch (IOException ignored) {
                    // Proceed to re-add even if removal raced with another member.
                }
            }
            commitAddMember(transport, followUp.rejoinRoom, followUp.rejoinGroupId, followUp.rejoinTarget, Set.of());
        }
    }

    private FollowUp applyWelcomeSync(JSONObject packet) throws IOException, JSONException {
        String welcome = packet.optString("welcome", "");
        if (welcome.isEmpty()) return null;
        String groupId = packet.getString("group_id");
        String target = packet.optString("target_user_code", "");
        if (!target.equalsIgnoreCase(leafIdentity)) {
            // Online broadcasts welcomes across sibling devices of the same account; ignore siblings cleanly.
            if (accountOf(target).equalsIgnoreCase(accountCode)) return null;
            throw new IOException("MLS 邀请的目标身份不匹配");
        }
        long epoch = packet.optLong("epoch", 0L);
        String digest = packet.optString("welcome_digest", "");
        String expectedDigest = sha256Hex(welcome.getBytes(StandardCharsets.UTF_8));
        if (epoch <= 0 || !digest.equalsIgnoreCase(expectedDigest)) {
            throw new IOException("MLS 邀请的版本或摘要无效");
        }

        boolean joinedFresh;
        JSONObject acceptPacket;
        JSONObject republishPacket = null;
        JSONObject syncPacket = null;
        synchronized (this) {
            ensureOpen();
            if (digest.equals(acceptedWelcomes.get(groupId))) {
                joinedFresh = false;
            } else {
                if (backend.epoch(handle, groupId) >= 0) {
                    backend.dropGroup(handle, groupId);
                }
                backend.join(handle, groupId, Base64.decode(welcome, Base64.NO_WRAP));
                acceptedWelcomes.put(groupId, digest);
                persistQuietly();
                joinedFresh = true;
            }
            String room = packet.optString("room", "");
            acceptPacket = ChatConnection.packet("mls.group.welcome.accept")
                    .put("protocol_version", MLS_PROTOCOL)
                    .put("group_id", groupId)
                    .put("room", room)
                    .put("target_user_code", leafIdentity)
                    .put("epoch", epoch)
                    .put("proposal_id", packet.optString("proposal_id", ""))
                    .put("welcome_digest", digest);
            if (!actorField().isEmpty()) acceptPacket.put("user_code", actorField());
            if (joinedFresh) {
                republishPacket = buildPublishKeyPackagePacket();
                syncPacket = ChatConnection.packet("mls.group.sync")
                        .put("group_id", groupId)
                        .put("room", room)
                        .put("epoch", epoch);
                if (!actorField().isEmpty()) syncPacket.put("user_code", actorField());
            }
        }
        return new FollowUp(acceptPacket, republishPacket, syncPacket, null, null, null);
    }

    private FollowUp applyProposalOrCommitSync(String groupId, JSONObject packet, boolean isCommit)
            throws IOException, JSONException {
        String encoded = packet.optString(isCommit ? "commit" : "proposal", "");
        if (encoded.isEmpty()) return null;
        long msgEpoch = packet.optLong("epoch", 0L);
        long needSyncEpoch = -1L;
        synchronized (this) {
            ensureOpen();
            long localEpoch = backend.epoch(handle, groupId);
            if (localEpoch < 0 || msgEpoch <= localEpoch) return null;
            if (localEpoch + 1L != msgEpoch) {
                needSyncEpoch = localEpoch;
            } else {
                byte[] bytes = Base64.decode(encoded, Base64.NO_WRAP);
                if (isCommit) backend.handleCommit(handle, groupId, bytes);
                else backend.handleProposal(handle, groupId, bytes);
                persistQuietly();
                return null;
            }
        }
        if (needSyncEpoch >= 0) {
            JSONObject sync = ChatConnection.packet("mls.group.sync")
                    .put("group_id", groupId)
                    .put("room", packet.optString("room", ""))
                    .put("epoch", needSyncEpoch);
            if (!actorField().isEmpty()) sync.put("user_code", actorField());
            return new FollowUp(null, null, sync, null, null, null);
        }
        return null;
    }

    private FollowUp applyRejoinRequestSync(JSONObject packet) throws IOException, JSONException {
        String groupId = packet.getString("group_id");
        String action = packet.optString("action", "");
        if ("reset".equalsIgnoreCase(action)) {
            synchronized (this) {
                ensureOpen();
                backend.dropGroup(handle, groupId);
                acceptedWelcomes.remove(groupId);
                persistQuietly();
            }
            return null;
        }
        String target = packet.optString("target_user_code", "").toLowerCase(Locale.ROOT);
        if (target.isEmpty() || target.equalsIgnoreCase(leafIdentity)) return null;
        boolean hasGroup;
        synchronized (this) {
            ensureOpen();
            hasGroup = backend.epoch(handle, groupId) >= 0;
        }
        if (!hasGroup) return null;
        return new FollowUp(null, null, null, groupId, packet.optString("room", ""), target);
    }

    void ensureEncryptedGroup(String groupId, String scope, List<String> targetAccounts,
                              RecoveryBackupClient.Transport transport) throws IOException, JSONException {
        long localEpoch;
        boolean hasLocal;
        synchronized (this) {
            ensureOpen();
            localEpoch = backend.epoch(handle, groupId);
            hasLocal = localEpoch >= 0;
        }

        JSONObject syncReq = ChatConnection.packet("mls.group.sync")
                .put("group_id", groupId)
                .put("room", scope)
                .put("epoch", Math.max(localEpoch, 0L));
        if (!actorField().isEmpty()) syncReq.put("user_code", actorField());
        JSONObject syncReply = transport.request(syncReq);
        for (int page = 0; page < 4 && "synced".equals(syncReply.optString("content")); page++) {
            long currentLocal;
            synchronized (this) {
                ensureOpen();
                currentLocal = backend.epoch(handle, groupId);
            }
            if (currentLocal < 0 || currentLocal >= syncReply.optLong("epoch", 0L)) {
                break;
            }
            JSONObject nextSync = ChatConnection.packet("mls.group.sync")
                    .put("group_id", groupId)
                    .put("room", scope)
                    .put("epoch", currentLocal);
            if (!actorField().isEmpty()) nextSync.put("user_code", actorField());
            syncReply = transport.request(nextSync);
        }

        if ("not_found".equals(syncReply.optString("content"))) {
            JSONObject createReq = ChatConnection.packet("mls.group.create")
                    .put("group_id", groupId)
                    .put("room", scope);
            if (!actorField().isEmpty()) createReq.put("user_code", actorField());
            JSONObject createReply = transport.request(createReq);
            if ("created".equals(createReply.optString("content"))) {
                synchronized (this) {
                    ensureOpen();
                    if (backend.epoch(handle, groupId) >= 0) backend.dropGroup(handle, groupId);
                    backend.create(handle, groupId);
                    persistQuietly();
                }
            } else if (!hasLocal) {
                requestRejoin(transport, groupId, scope, false);
                throw new IOException("正在等待成员同步加密钥匙，请稍后重试");
            }
        } else {
            boolean nowHas;
            synchronized (this) {
                ensureOpen();
                nowHas = backend.epoch(handle, groupId) >= 0;
            }
            if (!nowHas) {
                JSONArray users = syncReply.optJSONArray("users");
                boolean soleSelf = users == null || users.length() == 0
                        || (users.length() == 1 && leafIdentity.equalsIgnoreCase(users.optString(0)));
                // Either side of a DM may restart it, so a device that lost its keys starts a new DM
                // group and adds the peer's devices from their key packages instead of waiting for the
                // peer to come online. A group still waits for a member to add this device back.
                // The old group is only discarded once a key package of the peer's account exists to
                // rebuild it with.
                String peerAccount = soleSelf ? null : dmPeerAccount(groupId);
                boolean restartDm = false;
                if (peerAccount != null) {
                    try {
                        JSONObject peerReply = fetchKeyPackage(transport, scope, groupId, peerAccount);
                        JSONArray peerUsers = peerReply.optJSONArray("users");
                        restartDm = !accountKeyPackages(peerReply, peerAccount).isEmpty()
                                || ((peerUsers == null || peerUsers.length() == 0)
                                && !peerReply.optString("key_package", "").isEmpty());
                    } catch (IOException peerUnavailable) {
                        restartDm = false;
                    }
                }
                JSONObject rejoinReply = requestRejoin(transport, groupId, scope, soleSelf || restartDm);
                if (restartDm && "reset".equals(rejoinReply.optString("content"))) {
                    JSONObject createReq = ChatConnection.packet("mls.group.create")
                            .put("group_id", groupId)
                            .put("room", scope);
                    if (!actorField().isEmpty()) createReq.put("user_code", actorField());
                    if (!"created".equals(transport.request(createReq).optString("content"))) {
                        throw new IOException("重建加密私聊失败，请稍后重试");
                    }
                    synchronized (this) {
                        ensureOpen();
                        backend.create(handle, groupId);
                        persistQuietly();
                    }
                    // The members the server listed belonged to the old group.
                    syncReply.remove("users");
                } else if (soleSelf) {
                    JSONObject createReq = ChatConnection.packet("mls.group.create")
                            .put("group_id", groupId)
                            .put("room", scope);
                    if (!actorField().isEmpty()) createReq.put("user_code", actorField());
                    JSONObject createReply = transport.request(createReq);
                    if ("created".equals(createReply.optString("content"))) {
                        synchronized (this) {
                            ensureOpen();
                            backend.create(handle, groupId);
                            persistQuietly();
                        }
                    }
                } else {
                    throw new IOException("正在等待在线成员同步加密钥匙，请稍后重试");
                }
            }
        }

        Set<String> serverMembers = new HashSet<>();
        JSONArray syncUsers = syncReply.optJSONArray("users");
        if (syncUsers != null) {
            for (int i = 0; i < syncUsers.length(); i++) {
                String m = syncUsers.optString(i, "").trim().toLowerCase(Locale.ROOT);
                if (!m.isEmpty()) serverMembers.add(m);
            }
        }
        Set<String> roster = currentMembers(groupId);
        Set<String> knownMembers = new HashSet<>(roster);
        knownMembers.addAll(serverMembers);
        boolean includeSelfSiblings = leafIdentity.contains("#");
        for (String account : targetAccounts) {
            String lower = account.trim().toLowerCase(Locale.ROOT);
            if (lower.isEmpty()) continue;
            if (lower.equals(accountCode) && !includeSelfSiblings) continue;
            if (!includeSelfSiblings && knownMembers.contains(lower)) continue;
            try {
                commitAddMember(transport, scope, groupId, lower, knownMembers);
            } catch (IOException ignored) {
                // Offline peer without published key package yet will be added when they come online.
            }
        }
        String peer = dmPeerAccount(groupId);
        if (peer != null) {
            boolean peerPresent = false;
            for (String member : currentMembers(groupId)) {
                if (accountOf(member).equalsIgnoreCase(peer)) peerPresent = true;
            }
            if (!peerPresent) throw new IOException("对方暂无可用加密钥匙，消息未发送");
        }
    }

    private JSONObject requestRejoin(RecoveryBackupClient.Transport transport, String groupId, String scope, boolean reset)
            throws IOException, JSONException {
        JSONObject req = ChatConnection.packet("mls.group.rejoin_request")
                .put("group_id", groupId)
                .put("room", scope);
        if (reset) req.put("action", "reset");
        if (!actorField().isEmpty()) req.put("user_code", actorField());
        return transport.request(req);
    }

    private void commitAddMember(RecoveryBackupClient.Transport transport, String scope, String groupId,
                                 String target, Set<String> knownMembers) throws IOException, JSONException {
        if (target.contains("#")) {
            if (knownMembers.contains(target.toLowerCase(Locale.ROOT))) return;
            commitAddLeaf(transport, scope, groupId, target, null);
            return;
        }
        JSONObject pkgReply = fetchKeyPackage(transport, scope, groupId, target);
        JSONArray multi = pkgReply.optJSONArray("users");
        if (multi != null && multi.length() > 0) {
            for (String[] entry : accountKeyPackages(pkgReply, target)) {
                String leaf = entry[0];
                String kpB64 = entry[1];
                String lowerLeaf = leaf.toLowerCase(Locale.ROOT);
                if (lowerLeaf.equals(leafIdentity) || knownMembers.contains(lowerLeaf)) continue;
                try {
                    commitAddLeaf(transport, scope, groupId, leaf, kpB64);
                } catch (IOException ignored) {
                    // Best effort across sibling devices.
                }
            }
            return;
        }
        String lowerTarget = target.toLowerCase(Locale.ROOT);
        if (lowerTarget.equals(leafIdentity) || knownMembers.contains(lowerTarget)) return;
        String kp = pkgReply.optString("key_package", "");
        if (!kp.isEmpty()) {
            commitAddLeaf(transport, scope, groupId, target, kp);
        }
    }

    private void commitRemoveMember(RecoveryBackupClient.Transport transport, String scope, String groupId,
                                    String memberLeaf) throws IOException, JSONException {
        for (int attempt = 0; attempt < 3; attempt++) {
            JSONObject staged;
            synchronized (this) {
                ensureOpen();
                if (!currentMembersLocked(groupId).contains(memberLeaf.toLowerCase(Locale.ROOT))) {
                    return;
                }
                staged = new JSONObject(backend.removeStaged(handle, groupId, memberLeaf));
            }
            long nextEpoch = staged.getLong("epoch");
            String proposalId = "rm-" + UUID.randomUUID();
            String proposalB64 = staged.getString("proposal");
            String commitB64 = staged.getString("commit");
            try {
                JSONObject propReq = ChatConnection.packet("mls.group.proposal")
                        .put("protocol_version", MLS_PROTOCOL)
                        .put("room", scope)
                        .put("group_id", groupId)
                        .put("epoch", nextEpoch)
                        .put("proposal_id", proposalId)
                        .put("action", "remove")
                        .put("target_user_code", memberLeaf)
                        .put("proposal", proposalB64);
                if (!actorField().isEmpty()) propReq.put("user_code", actorField());
                transport.request(propReq);

                JSONObject commitReq = ChatConnection.packet("mls.group.commit")
                        .put("protocol_version", MLS_PROTOCOL)
                        .put("room", scope)
                        .put("group_id", groupId)
                        .put("epoch", nextEpoch)
                        .put("proposal_id", proposalId)
                        .put("commit", commitB64);
                if (!actorField().isEmpty()) commitReq.put("user_code", actorField());
                transport.request(commitReq);
            } catch (ChatConnection.StaleEpochException stale) {
                rollbackAndSync(transport, scope, groupId);
                continue;
            } catch (IOException error) {
                rollbackPendingOnly(groupId);
                throw error;
            }
            synchronized (this) {
                ensureOpen();
                backend.applyPendingCommit(handle, groupId);
                persistQuietly();
            }
            return;
        }
        throw new IOException("并发移除成员重试次数已用尽，请稍后再试");
    }

    private void commitAddLeaf(RecoveryBackupClient.Transport transport, String scope, String groupId,
                               String memberLeaf, String kpB64) throws IOException, JSONException {
        for (int attempt = 0; attempt < 3; attempt++) {
            String encodedKp = kpB64;
            if (encodedKp == null || encodedKp.isEmpty()) {
                JSONObject fetch = transport.request(ChatConnection.packet("mls.key_package.fetch")
                        .put("protocol_version", MLS_PROTOCOL)
                        .put("room", scope)
                        .put("group_id", groupId)
                        .put("target_user_code", memberLeaf));
                encodedKp = fetch.getString("key_package");
            }
            byte[] kpBytes = Base64.decode(encodedKp, Base64.NO_WRAP);
            JSONObject staged;
            synchronized (this) {
                ensureOpen();
                if (currentMembersLocked(groupId).contains(memberLeaf.toLowerCase(Locale.ROOT))) {
                    return;
                }
                staged = new JSONObject(backend.addStaged(handle, groupId, kpBytes, memberLeaf));
            }
            long nextEpoch = staged.getLong("epoch");
            String proposalId = "add-" + UUID.randomUUID();
            String proposalB64 = staged.getString("proposal");
            String commitB64 = staged.getString("commit");
            String welcomeB64 = staged.getString("welcome");

            try {
                JSONObject propReq = ChatConnection.packet("mls.group.proposal")
                        .put("protocol_version", MLS_PROTOCOL)
                        .put("room", scope)
                        .put("group_id", groupId)
                        .put("epoch", nextEpoch)
                        .put("proposal_id", proposalId)
                        .put("action", "add")
                        .put("target_user_code", memberLeaf)
                        .put("proposal", proposalB64);
                if (!actorField().isEmpty()) propReq.put("user_code", actorField());
                transport.request(propReq);

                JSONObject commitReq = ChatConnection.packet("mls.group.commit")
                        .put("protocol_version", MLS_PROTOCOL)
                        .put("room", scope)
                        .put("group_id", groupId)
                        .put("epoch", nextEpoch)
                        .put("proposal_id", proposalId)
                        .put("commit", commitB64);
                if (!actorField().isEmpty()) commitReq.put("user_code", actorField());
                transport.request(commitReq);
            } catch (ChatConnection.StaleEpochException stale) {
                rollbackAndSync(transport, scope, groupId);
                kpB64 = null;
                continue;
            } catch (IOException error) {
                rollbackPendingOnly(groupId);
                throw error;
            }

            synchronized (this) {
                ensureOpen();
                backend.applyPendingCommit(handle, groupId);
                persistQuietly();
            }

            JSONObject welcomeReq = ChatConnection.packet("mls.group.welcome")
                    .put("protocol_version", MLS_PROTOCOL)
                    .put("room", scope)
                    .put("group_id", groupId)
                    .put("epoch", nextEpoch)
                    .put("proposal_id", proposalId)
                    .put("target_user_code", memberLeaf)
                    .put("welcome", welcomeB64)
                    .put("welcome_digest", sha256Hex(welcomeB64.getBytes(StandardCharsets.UTF_8)));
            if (!actorField().isEmpty()) welcomeReq.put("user_code", actorField());
            transport.request(welcomeReq);
            return;
        }
        throw new IOException("并发成员变更重试次数已用尽，请稍后再试");
    }

    private void rollbackPendingOnly(String groupId) {
        synchronized (this) {
            if (closed) return;
            try {
                backend.discardPending(handle, groupId);
            } catch (IOException ignored) {
                // Best-effort rollback.
            }
        }
    }

    private void rollbackAndSync(RecoveryBackupClient.Transport transport, String scope, String groupId)
            throws IOException, JSONException {
        long localEpoch;
        synchronized (this) {
            ensureOpen();
            try {
                backend.discardPending(handle, groupId);
            } catch (IOException ignored) {
                // No pending commit to discard.
            }
            localEpoch = Math.max(backend.epoch(handle, groupId), 0L);
        }
        JSONObject syncReq = ChatConnection.packet("mls.group.sync")
                .put("group_id", groupId)
                .put("room", scope)
                .put("epoch", localEpoch);
        if (!actorField().isEmpty()) syncReq.put("user_code", actorField());
        transport.request(syncReq);
    }

    private Set<String> currentMembers(String groupId) throws IOException, JSONException {
        synchronized (this) {
            ensureOpen();
            return currentMembersLocked(groupId);
        }
    }

    private Set<String> currentMembersLocked(String groupId) throws IOException, JSONException {
        Set<String> out = new HashSet<>();
        if (backend.epoch(handle, groupId) < 0) return out;
        JSONArray arr = new JSONArray(backend.members(handle, groupId));
        for (int i = 0; i < arr.length(); i++) {
            out.add(arr.optString(i, "").toLowerCase(Locale.ROOT));
        }
        return out;
    }

    synchronized JSONObject protectTextEnvelope(String groupId, String messageId, String plaintext)
            throws IOException, JSONException {
        ensureOpen();
        long epoch = backend.epoch(handle, groupId);
        if (epoch < 0) throw new IOException("MLS 加密组尚未就绪");
        byte[] cipher = backend.protectText(handle, groupId, plaintext.getBytes(StandardCharsets.UTF_8));
        if (messageId != null && !messageId.isEmpty()) {
            decryptedCache.put(accountCode + ":" + messageId, plaintext);
        }
        persistQuietly();
        return new JSONObject()
                .put("v", 1)
                .put("alg", MLS_TEXT_ALG)
                .put("group_id", groupId)
                .put("epoch", epoch)
                .put("ciphertext", Base64.encodeToString(cipher, Base64.NO_WRAP));
    }

    synchronized String decryptPacketContent(JSONObject packet) {
        JSONObject crypto = packet.optJSONObject("crypto");
        if (crypto == null || !MLS_TEXT_ALG.equals(crypto.optString("alg"))) {
            return null;
        }
        if (packet.optBoolean("recalled")) {
            return "消息已撤回";
        }
        String sender = packet.optString("user_code", "").toLowerCase(Locale.ROOT);
        String msgId = packet.optString("message_id", "");
        String cacheKey = accountOf(sender) + ":" + msgId;
        String cached = decryptedCache.get(cacheKey);
        if (cached != null) return cached;

        if (closed || crypto.optInt("v", 0) != 1) return UNDECRYPTABLE_PLACEHOLDER;
        String groupId = crypto.optString("group_id", "");
        String ciphertextB64 = crypto.optString("ciphertext", "");
        if (groupId.isEmpty() || ciphertextB64.isEmpty()) return UNDECRYPTABLE_PLACEHOLDER;
        try {
            if (backend.epoch(handle, groupId) < 0) return UNDECRYPTABLE_PLACEHOLDER;
            byte[] cipher = Base64.decode(ciphertextB64, Base64.NO_WRAP);
            byte[] plain = backend.unprotectText(handle, groupId, cipher, accountOf(sender));
            String text = new String(plain, StandardCharsets.UTF_8);
            if (!msgId.isEmpty()) decryptedCache.put(cacheKey, text);
            persistQuietly();
            return text;
        } catch (IOException | IllegalArgumentException error) {
            return UNDECRYPTABLE_PLACEHOLDER;
        }
    }

    private void persistQuietly() {
        try {
            if (keyProvider != null) {
                MlsKeyStore.saveSnapshot(appContext, leafIdentity, handle, keyProvider, backend);
            } else {
                MlsKeyStore.saveSnapshot(appContext, leafIdentity, handle);
            }
        } catch (GeneralSecurityException | IOException ignored) {
            // Persistence failure is non-fatal for the in-memory session.
        }
    }

    private void ensureOpen() throws IOException {
        if (closed) throw new IOException("MLS 会话已关闭");
    }

    @Override
    public synchronized void close() {
        if (closed) return;
        closed = true;
        backend.free(handle);
        handle = 0L;
    }

    private static String sha256Hex(byte[] data) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(data);
            StringBuilder out = new StringBuilder(digest.length * 2);
            for (byte b : digest) out.append(String.format(Locale.ROOT, "%02x", b & 0xff));
            return out.toString();
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("设备不支持 SHA-256", error);
        }
    }
}

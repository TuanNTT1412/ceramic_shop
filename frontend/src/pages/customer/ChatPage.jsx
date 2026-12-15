import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { chatApi } from '../../api';
import { ChatHeader } from '../../components/chat/ChatHeader';
import { ChatInput } from '../../components/chat/ChatInput';
import { ChatModelSelect } from '../../components/chat/ChatModelSelect';
import { ChatMessage } from '../../components/chat/ChatMessage';
import { ChatSidebar } from '../../components/chat/ChatSidebar';
import { ROUTES } from '../../constants';
import { useAuth, useTheme, useToast } from '../../context';
import { getErrorMessage } from '../../utils/format';

const SUGGESTED_PROMPTS = [
  'Giúp tôi chọn đồ gốm trang trí phòng khách.',
  'Shop có sản phẩm nào dưới 500.000đ?',
  'Nên vệ sinh và bảo quản đồ gốm thế nào?',
  'Gợi ý đồ gốm làm quà tân gia.',
  'Cửa hàng có chính sách giao hàng thế nào?',
];

function createRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function mergeMessages(current, received) {
  const byId = new Map([...current, ...received].map((message) => [message.id, message]));
  return [...byId.values()].sort((a, b) => a.sequence - b.sequence);
}

function mapChatError(error) {
  const status = error?.response?.status;
  const code = error?.response?.data?.code;
  const backendMessage = error?.response?.data?.message;

  if (error?.code === 'CHAT_INVALID_RESPONSE') {
    return { message: error.message, retryable: true, isTimeout: true };
  }
  if (['ECONNABORTED', 'ETIMEDOUT'].includes(error?.code) || status === 504 || code === 'CHATBOT_TIMEOUT') {
    return {
      message:
        'Trợ lý AI phản hồi lâu hơn dự kiến. Bạn có thể đồng bộ lại cuộc trò chuyện hoặc thử gửi lại.',
      retryable: true,
      isTimeout: true,
    };
  }
  if (!error?.response) {
    return {
      message: 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng và thử lại.',
      retryable: true,
      isTimeout: false,
    };
  }
  if (status === 401) {
    return {
      message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
      retryable: false,
      isTimeout: false,
    };
  }
  if (status === 409 && (code === 'CHAT_TURN_IN_PROGRESS' || code === 'CHAT_TURN_EXPIRED')) {
    return {
      message: backendMessage || 'Cuộc trò chuyện đang xử lý lượt trước. Vui lòng chờ hoặc đồng bộ lại.',
      retryable: true,
      isTimeout: true,
    };
  }
  if (status === 429 && code === 'CHAT_RATE_LIMIT') {
    return {
      message: 'Bạn đang gửi câu hỏi quá nhanh. Vui lòng chờ một lát rồi thử lại.',
      retryable: true,
      isTimeout: false,
    };
  }
  if (status === 503 || status === 429) {
    return {
      message:
        backendMessage || 'Trợ lý đang bận hoặc bị giới hạn lượt sử dụng. Bạn có thể thử lại sau.',
      retryable: true,
      isTimeout: false,
    };
  }
  if (status === 502) {
    return {
      message:
        backendMessage ||
        'Dịch vụ trợ lý AI tạm thời gặp sự cố. Bạn có thể thử lại sau.',
      retryable: true,
      isTimeout: false,
    };
  }
  return {
    message: getErrorMessage(error, 'Không thể gửi câu hỏi lúc này. Vui lòng thử lại.'),
    retryable: false,
    isTimeout: false,
  };
}

export const ChatPage = () => {
  const { user, logout } = useAuth();
  return <ChatSession key={user?.id} user={user} logout={logout} />;
};

function ChatSession({ user, logout }) {
  const { conversationId: routeConversationId } = useParams();
  const { key: routeKey } = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const { isDark } = useTheme();

  // Models
  const [models, setModels] = useState([]);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [modelsError, setModelsError] = useState(null);
  const [newChatModel, setNewChatModel] = useState('');
  const [isUpdatingModel, setIsUpdatingModel] = useState(false);

  // Conversations list
  const [conversations, setConversations] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState(null);
  const [isLoadingMoreConvs, setIsLoadingMoreConvs] = useState(false);

  // Active conversation & messages
  const [messagesByConv, setMessagesByConv] = useState({});
  const [nextBeforeByConv, setNextBeforeByConv] = useState({});
  const [loadingMessagesByConv, setLoadingMessagesByConv] = useState(() => new Set());
  const [loadingOlderConvId, setLoadingOlderConvId] = useState(null);
  const [messagesErrorByConv, setMessagesErrorByConv] = useState({});

  // Input & sending state (scoped per conversation ID or 'NEW')
  const [draftByConv, setDraftByConv] = useState({});
  const [pendingUserMsgByConv, setPendingUserMsgByConv] = useState({});
  const [sendingConvIds, setSendingConvIds] = useState(() => new Set());
  const [failedTurnByConv, setFailedTurnByConv] = useState({});

  // UI state
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const messagesContainerRef = useRef(null);
  const isNearBottomRef = useRef(true);
  const activeRouteConvRef = useRef(routeConversationId || null);
  const activeRouteKeyRef = useRef(routeKey);
  const session = useRef(null);
  const historyLoads = useRef(new Map());
  const sending = useRef(new Set());
  const deleted = useRef(new Set());

  useLayoutEffect(() => {
    activeRouteConvRef.current = routeConversationId || null;
    activeRouteKeyRef.current = routeKey;
  }, [routeConversationId, routeKey]);

  useEffect(() => {
    const controller = new AbortController();
    session.current = controller;
    return () => controller.abort();
  }, []);

  const modelNameMap = useMemo(() => {
    const map = {};
    for (const m of models) {
      if (m?.id) map[m.id] = m.name || m.id;
    }
    return map;
  }, [models]);

  const defaultModelId = useMemo(() => {
    return (
      models.find((m) => m.default && m.enabled !== false)?.id ||
      models.find((m) => m.enabled !== false)?.id ||
      models[0]?.id ||
      ''
    );
  }, [models]);

  const loadModels = useCallback(async () => {
    const signal = session.current.signal;
    setModelsLoading(true);
    setModelsError(null);
    try {
      const data = await chatApi.getModels({ signal });
      if (signal.aborted) return;
      setModels(data);
    } catch (err) {
      if (!signal.aborted) setModelsError(getErrorMessage(err, 'Không thể tải danh sách mô hình AI.'));
    } finally {
      if (!signal.aborted) setModelsLoading(false);
    }
  }, []);

  const loadConversations = useCallback(async () => {
    const signal = session.current.signal;
    setListLoading(true);
    setListError(null);
    try {
      const data = await chatApi.listConversations({ limit: 30 }, { signal });
      if (signal.aborted) return;
      setConversations((prev) => {
        const byId = new Map(prev.map((conv) => [conv.id, conv]));
        for (const conv of data.conversations) {
          if (deleted.current.has(conv.id)) continue;
          if (!byId.has(conv.id) || byId.get(conv.id).updatedAt <= conv.updatedAt) byId.set(conv.id, conv);
        }
        return [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id));
      });
      setNextCursor(data.nextCursor ?? null);
    } catch (err) {
      if (!signal.aborted) setListError(getErrorMessage(err, 'Không thể tải lịch sử cuộc trò chuyện.'));
    } finally {
      if (!signal.aborted) setListLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    const signal = session.current.signal;
    queueMicrotask(() => {
      if (signal.aborted) return;
      loadModels();
      loadConversations();
    });
  }, [user?.id, loadModels, loadConversations]);

  const handleLoadMoreConversations = async () => {
    if (!nextCursor || isLoadingMoreConvs) return;
    const signal = session.current.signal;
    setIsLoadingMoreConvs(true);
    try {
      const data = await chatApi.listConversations({ limit: 30, cursor: nextCursor }, { signal });
      if (signal.aborted) return;
      setConversations((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        const appended = data.conversations.filter((c) => !seen.has(c.id) && !deleted.current.has(c.id));
        return [...prev, ...appended];
      });
      setNextCursor(data.nextCursor ?? null);
    } catch (err) {
      if (!signal.aborted) toast.error(getErrorMessage(err, 'Không thể tải thêm lịch sử hội thoại.'));
    } finally {
      if (!signal.aborted) setIsLoadingMoreConvs(false);
    }
  };

  const loadConversationAndMessages = useCallback(
    async (convId) => {
      if (!convId) return;
      const sessionSignal = session.current.signal;
      const controller = new AbortController();
      const loads = historyLoads.current;
      loads.get(convId)?.abort();
      loads.set(convId, controller);
      const signal = AbortSignal.any([sessionSignal, controller.signal]);
      const isCurrent = () => !sessionSignal.aborted && loads.get(convId) === controller;
      const finish = () => {
        if (!isCurrent()) return;
        loads.delete(convId);
        setLoadingMessagesByConv(new Set(loads.keys()));
      };
      setLoadingMessagesByConv(new Set(loads.keys()));
      setMessagesErrorByConv((prev) => ({ ...prev, [convId]: null }));
      // The total deadline also covers time spent waiting for a shared auth refresh.
      const timeout = setTimeout(() => {
        if (isCurrent() && !deleted.current.has(convId)) {
          setMessagesErrorByConv((prev) => ({
            ...prev, [convId]: 'Tải lịch sử cuộc trò chuyện quá lâu. Bạn có thể thử lại.',
          }));
        }
        finish();
        controller.abort();
      }, 15000);
      try {
        const [conv, msgPage] = await Promise.all([
          chatApi.getConversation(convId, { signal }),
          chatApi.getMessages(convId, { limit: 30 }, { signal }),
        ]);
        if (!isCurrent() || deleted.current.has(convId)) return;

        setConversations((prev) => {
          const exists = prev.some((c) => c.id === conv.id);
          if (!exists) return [conv, ...prev];
          return prev.map((c) => (c.id === conv.id && c.updatedAt <= conv.updatedAt ? conv : c));
        });
        setMessagesByConv((prev) => ({ ...prev, [convId]: mergeMessages(prev[convId] || [], msgPage.messages) }));
        setNextBeforeByConv((prev) => ({
          ...prev,
          [convId]: Object.hasOwn(prev, convId) ? prev[convId] : msgPage.nextBefore ?? null,
        }));
        setFailedTurnByConv((prev) => {
          const failed = prev[convId];
          if (!failed || !msgPage.messages.some((msg) => msg.role === 'ASSISTANT' && msg.requestId === failed.requestId)) return prev;
          const next = { ...prev };
          delete next[convId];
          return next;
        });
      } catch (err) {
        if (!isCurrent() || deleted.current.has(convId)) return;
        if (err?.response?.status === 404) {
          if (activeRouteConvRef.current === convId) {
            toast.warning('Cuộc trò chuyện không tồn tại hoặc bạn không có quyền truy cập.');
            navigate(ROUTES.CHAT, { replace: true });
          }
          return;
        }
        setMessagesErrorByConv((prev) => ({
          ...prev,
          [convId]: getErrorMessage(err, 'Không thể tải nội dung cuộc trò chuyện.'),
        }));
      } finally {
        clearTimeout(timeout);
        finish();
      }
    },
    [navigate, toast]
  );

  // Khi routeConversationId thay đổi (hoặc reload trang tại /chat/:id), xác minh với Backend
  useEffect(() => {
    if (!user?.id || !routeConversationId) return;
    const signal = session.current.signal;
    isNearBottomRef.current = true;
    queueMicrotask(() => {
      if (!signal.aborted) loadConversationAndMessages(routeConversationId);
    });
  }, [user?.id, routeConversationId, loadConversationAndMessages]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === routeConversationId) || null,
    [conversations, routeConversationId]
  );

  const activeMessages = useMemo(
    () => (routeConversationId ? messagesByConv[routeConversationId] || [] : []),
    [messagesByConv, routeConversationId]
  );

  const currentTurnKey = routeConversationId || 'NEW';
  const draftInput = draftByConv[currentTurnKey] || '';
  const isSendingCurrent = sendingConvIds.has(currentTurnKey);
  const pendingUserMsg = pendingUserMsgByConv[currentTurnKey] || null;
  const currentFailedTurn = failedTurnByConv[currentTurnKey] || null;

  const preferredModel = routeConversationId
    ? activeConversation?.selectedModel
    : newChatModel || defaultModelId;
  const modelIsEnabled = (id) => models.some((model) => model.id === id && model.enabled);
  const selectedModel = modelIsEnabled(preferredModel) ? preferredModel : '';
  const chatInputDisabled = !selectedModel || isUpdatingModel || Boolean(routeConversationId && !activeConversation);
  const isLoadingHistory = loadingMessagesByConv.has(routeConversationId);

  // Smart auto-scroll
  const scrollToBottom = useCallback(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => {
    if (isNearBottomRef.current) {
      scrollToBottom();
    }
  }, [activeMessages.length, pendingUserMsg, isSendingCurrent, scrollToBottom]);

  const handleScrollMessages = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 120;
  };

  const handleLoadOlderMessages = async () => {
    if (!routeConversationId) return;
    const before = nextBeforeByConv[routeConversationId];
    if (!before || loadingOlderConvId === routeConversationId) return;
    const signal = session.current.signal;

    setLoadingOlderConvId(routeConversationId);
    try {
      const data = await chatApi.getMessages(routeConversationId, { limit: 30, before }, { signal });
      if (signal.aborted || deleted.current.has(routeConversationId)) return;
      setMessagesByConv((prev) => ({
        ...prev, [routeConversationId]: mergeMessages(prev[routeConversationId] || [], data.messages),
      }));
      setNextBeforeByConv((prev) => ({
        ...prev,
        [routeConversationId]: data.nextBefore ?? null,
      }));
    } catch (err) {
      if (!signal.aborted) toast.error(getErrorMessage(err, 'Không thể tải tin nhắn cũ hơn.'));
    } finally {
      if (!signal.aborted) setLoadingOlderConvId((current) => current === routeConversationId ? null : current);
    }
  };

  const handleSelectModel = async (modelId) => {
    if (!modelIsEnabled(modelId)) return;
    if (!routeConversationId) {
      setNewChatModel(modelId);
      return;
    }
    if (!activeConversation || activeConversation.selectedModel === modelId) return;
    const signal = session.current.signal;

    setIsUpdatingModel(true);
    try {
      const updated = await chatApi.updateConversation(routeConversationId, {
        selectedModel: modelId,
      }, { signal });
      if (signal.aborted) return;
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      toast.success(`Đã chuyển sang mô hình ${modelNameMap[modelId] || modelId} cho lượt tiếp theo.`);
    } catch (err) {
      if (!signal.aborted) toast.error(getErrorMessage(err, 'Không thể cập nhật mô hình cho cuộc trò chuyện này.'));
    } finally {
      if (!signal.aborted) setIsUpdatingModel(false);
    }
  };

  const handleRenameConversation = async (convId, newTitle) => {
    const signal = session.current.signal;
    try {
      const updated = await chatApi.updateConversation(convId, { title: newTitle }, { signal });
      if (signal.aborted) return false;
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      return true;
    } catch (err) {
      if (!signal.aborted) toast.error(getErrorMessage(err, 'Không thể đổi tên cuộc trò chuyện.'));
      return false;
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    const signal = session.current.signal;
    const deletingId = deleteTarget.id;
    setIsDeleting(true);
    try {
      await chatApi.deleteConversation(deletingId, { signal });
      if (signal.aborted) return;
      deleted.current.add(deletingId);
      setConversations((prev) => prev.filter((c) => c.id !== deletingId));
      setMessagesByConv((prev) => {
        const copy = { ...prev };
        delete copy[deletingId];
        return copy;
      });
      setFailedTurnByConv((prev) => {
        const copy = { ...prev };
        delete copy[deletingId];
        return copy;
      });
      setDeleteTarget(null);
      toast.success('Đã xóa cuộc trò chuyện.');
      if (activeRouteConvRef.current === deletingId) {
        navigate(ROUTES.CHAT, { replace: true });
      }
    } catch (err) {
      if (!signal.aborted) toast.error(getErrorMessage(err, 'Không thể xóa cuộc trò chuyện.'));
    } finally {
      if (!signal.aborted) setIsDeleting(false);
    }
  };

  const executeSendTurn = async ({ targetConvId, question, requestId, clearInputOnStart }) => {
    const turnKey = targetConvId || 'NEW';
    const startingRouteKey = activeRouteKeyRef.current;
    const signal = session.current.signal;
    if (signal.aborted || sending.current.has(turnKey)) return;
    sending.current.add(turnKey);

    setSendingConvIds((prev) => {
      const next = new Set(prev);
      next.add(turnKey);
      return next;
    });
    setFailedTurnByConv((prev) => {
      const copy = { ...prev };
      delete copy[turnKey];
      return copy;
    });

    if (clearInputOnStart) {
      setDraftByConv((prev) => ({ ...prev, [turnKey]: '' }));
    }
    isNearBottomRef.current = true;

    let resolvedConvId = targetConvId;

    try {
      if (!resolvedConvId) {
        const created = await chatApi.createConversation(
          selectedModel ? { selectedModel } : {}, { signal }
        );
        if (signal.aborted) return;
        resolvedConvId = created.id;
        setConversations((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
        setMessagesByConv((prev) => ({ ...prev, [resolvedConvId]: [] }));

        // Chuyển URL sang conversation mới nếu người dùng vẫn đang ở màn hình chat mới
        if (activeRouteConvRef.current === null && activeRouteKeyRef.current === startingRouteKey) {
          navigate(`${ROUTES.CHAT}/${encodeURIComponent(resolvedConvId)}`, { replace: true });
        }
      }

      const activeKey = resolvedConvId;
      if (!targetConvId) sending.current.delete(turnKey);
      sending.current.add(activeKey);
      setSendingConvIds((prev) => {
        const next = new Set(prev);
        if (!targetConvId) next.delete(turnKey);
        next.add(activeKey);
        return next;
      });
      setPendingUserMsgByConv((prev) => ({
        ...prev,
        [activeKey]: {
          id: `pending-${requestId}`,
          role: 'USER',
          content: question,
          requestId,
          isPending: true,
        },
      }));

      const result = await chatApi.sendMessage(resolvedConvId, { question, requestId }, { signal });
      if (signal.aborted || deleted.current.has(activeKey)) return;

      setPendingUserMsgByConv((prev) => {
        const copy = { ...prev };
        delete copy[activeKey];
        return copy;
      });

      setMessagesByConv((prev) => ({
        ...prev, [activeKey]: mergeMessages(prev[activeKey] || [], [result.userMessage, result.assistantMessage]),
      }));

      // Cập nhật lại metadata conversation (title tự sinh từ câu đầu & updatedAt để lên đầu danh sách)
      chatApi
        .getConversation(resolvedConvId, { signal })
        .then((freshConv) => {
          if (signal.aborted || deleted.current.has(activeKey)) return;
          setConversations((prev) => {
            if (prev.some((c) => c.id === freshConv.id && c.updatedAt > freshConv.updatedAt)) return prev;
            const others = prev.filter((c) => c.id !== freshConv.id);
            return [freshConv, ...others];
          });
        })
        .catch(() => {
          // Không làm gián đoạn luồng chat nếu sync metadata thất bại
        });
    } catch (err) {
      if (signal.aborted || (resolvedConvId && deleted.current.has(resolvedConvId))) return;
      const errorKey = resolvedConvId || 'NEW';
      setPendingUserMsgByConv((prev) => {
        const copy = { ...prev };
        delete copy[errorKey];
        return copy;
      });

      const mapped = mapChatError(err);
      if (err?.response?.data?.code === 'CHAT_INVALID_MODEL') loadModels();
      if (mapped.retryable && resolvedConvId) {
        setFailedTurnByConv((prev) => ({
          ...prev,
          [resolvedConvId]: {
            question,
            requestId,
            errorMessage: mapped.message,
            isTimeout: mapped.isTimeout,
          },
        }));
        // Đồng bộ lại messages để nếu Backend đã lưu tin USER thì hiển thị đúng từ server
        loadConversationAndMessages(resolvedConvId);
      } else {
        // Nếu tạo conversation hoặc gửi thất bại trước khi lưu, khôi phục lại nội dung vào ô nhập
        const draftKey = resolvedConvId || turnKey;
        setDraftByConv((prev) => ({ ...prev, [draftKey]: prev[draftKey] || question }));
        const isTurnVisible = resolvedConvId
          ? activeRouteConvRef.current === resolvedConvId
          : activeRouteKeyRef.current === startingRouteKey;
        if (isTurnVisible) toast.error(mapped.message);
      }
    } finally {
      const finishedKey = resolvedConvId || turnKey;
      sending.current.delete(finishedKey);
      if (!signal.aborted) setSendingConvIds((prev) => {
        const next = new Set(prev);
        next.delete(finishedKey);
        return next;
      });
    }
  };

  const handleSend = (overrideQuestion) => {
    const raw = typeof overrideQuestion === 'string' ? overrideQuestion : draftInput;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 1500 || chatInputDisabled) return;

    executeSendTurn({
      targetConvId: routeConversationId || null,
      question: trimmed,
      requestId: createRequestId(),
      clearInputOnStart: typeof overrideQuestion !== 'string',
    });
  };

  const handleRetryFailedTurn = () => {
    if (!routeConversationId || !currentFailedTurn || chatInputDisabled) return;
    executeSendTurn({
      targetConvId: routeConversationId,
      question: currentFailedTurn.question,
      requestId: currentFailedTurn.requestId,
      clearInputOnStart: false,
    });
  };

  const handleLogout = async () => {
    session.current?.abort();
    await logout();
  };

  const showWelcomeScreen =
    !routeConversationId ||
    (!isLoadingHistory &&
      activeMessages.length === 0 &&
      !pendingUserMsg &&
      !currentFailedTurn &&
      !isSendingCurrent &&
      !messagesErrorByConv[routeConversationId]);

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-surface font-sans text-on-surface dark:bg-[var(--dark-bg-page)] dark:text-[#FAF3EA]">
      <ChatSidebar
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        conversations={conversations}
        isLoading={listLoading}
        error={listError}
        hasMore={Boolean(nextCursor)}
        isLoadingMore={isLoadingMoreConvs}
        onLoadMore={handleLoadMoreConversations}
        onRetryList={loadConversations}
        activeConversationId={routeConversationId || null}
        onSelectConversation={(id) => navigate(`${ROUTES.CHAT}/${encodeURIComponent(id)}`)}
        onNewConversation={() => navigate(ROUTES.CHAT)}
        onRenameConversation={handleRenameConversation}
        onRequestDeleteConversation={(conv) => setDeleteTarget(conv)}
        user={user}
        onLogout={handleLogout}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <ChatHeader
          title={activeConversation?.title}
          onOpenSidebar={() => setIsMobileSidebarOpen(true)}
        />

        {/* Khu vực hiển thị tin nhắn */}
        <div
          ref={messagesContainerRef}
          onScroll={handleScrollMessages}
          className="flex-1 overflow-y-auto px-3 py-5 sm:px-6"
        >
          <div className="mx-auto max-w-4xl space-y-5">
            {routeConversationId && nextBeforeByConv[routeConversationId] && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={handleLoadOlderMessages}
                  disabled={loadingOlderConvId === routeConversationId}
                  className="rounded-full border border-outline-variant/50 bg-surface-container-low px-4 py-1.5 text-xs font-medium text-on-surface-variant hover:border-primary hover:text-primary dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-card)] dark:text-[#C6B5A7] cursor-pointer"
                >
                  {loadingOlderConvId === routeConversationId
                    ? 'Đang tải tin nhắn cũ...'
                    : 'Xem tin nhắn cũ hơn'}
                </button>
              </div>
            )}

            {isLoadingHistory && (
              <div role="status" className="py-12 text-center text-sm text-on-surface-variant">
                Đang tải lịch sử cuộc trò chuyện...
              </div>
            )}

            {routeConversationId && messagesErrorByConv[routeConversationId] && (
              <div
                role="alert"
                className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
              >
                <p>{messagesErrorByConv[routeConversationId]}</p>
                <button
                  type="button"
                  onClick={() => loadConversationAndMessages(routeConversationId)}
                  className="mt-2 font-semibold underline underline-offset-4 cursor-pointer"
                >
                  Thử lại
                </button>
              </div>
            )}

            {showWelcomeScreen && (
              <div className="flex flex-col items-center justify-center py-8 text-center sm:py-14">
                <div className="relative mb-5 h-16 w-16">
                  <img
                    src="/images/logo_v1.png"
                    alt="Gốm sứ Hữu Nhật"
                    className={`h-full w-full object-contain ${isDark ? 'hidden' : 'block'}`}
                  />
                  <img
                    src="/images/logo_dark.png"
                    alt="Gốm sứ Hữu Nhật"
                    className={`h-full w-full object-contain ${isDark ? 'block' : 'hidden'}`}
                  />
                </div>
                <h2 className="font-headline text-2xl font-bold text-on-surface dark:text-[#FAF3EA] sm:text-3xl">
                  Xin chào! Tôi có thể giúp gì cho bạn?
                </h2>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-on-surface-variant dark:text-[#C6B5A7]">
                  Tìm hiểu về gốm sứ, khám phá sản phẩm, cách vệ sinh bảo quản, tư vấn phong cách và
                  chính sách cửa hàng Gốm sứ Hữu Nhật.
                </p>

                <div className="mt-7 grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={isSendingCurrent || chatInputDisabled}
                      onClick={() => handleSend(prompt)}
                      className="rounded-xl border border-outline-variant/40 bg-surface-container-low px-4 py-3 text-left text-xs font-medium text-on-surface transition-all hover:border-primary hover:bg-primary/5 dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-card)] dark:text-[#FAF3EA] dark:hover:border-[#E9AD75] cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {(!showWelcomeScreen || isSendingCurrent) && (
              <>
                {activeMessages.map((msg) => (
                  <ChatMessage key={msg.id} message={msg} modelNameMap={modelNameMap} />
                ))}

                {pendingUserMsg &&
                  !activeMessages.some((m) => m.requestId === pendingUserMsg.requestId) && (
                    <ChatMessage message={pendingUserMsg} modelNameMap={modelNameMap} />
                  )}

                {isSendingCurrent && (
                  <div className="flex items-start gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-outline-variant/40 bg-surface-container-low text-primary dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-card)] dark:text-[#E9AD75]">
                      <span className="material-symbols-outlined animate-spin text-[18px]">
                        progress_activity
                      </span>
                    </div>
                    <div className="rounded-2xl rounded-tl-sm border border-outline-variant/35 bg-surface-container-low px-4 py-3 text-xs text-on-surface-variant dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-card)] dark:text-[#C6B5A7]">
                      Trợ lý Hữu Nhật đang tra cứu và tổng hợp câu trả lời...
                    </div>
                  </div>
                )}

                {currentFailedTurn && !isSendingCurrent && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200"
                  >
                    <p className="font-medium">{currentFailedTurn.errorMessage}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRetryFailedTurn}
                        disabled={chatInputDisabled}
                        className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-on-primary hover:bg-primary/90 dark:bg-[var(--dark-primary)] dark:text-[var(--dark-on-primary)] cursor-pointer"
                      >
                        Thử lại lượt này
                      </button>
                      {currentFailedTurn.isTimeout && routeConversationId && (
                        <button
                          type="button"
                          onClick={() => loadConversationAndMessages(routeConversationId)}
                          className="rounded-lg border border-outline-variant/50 bg-surface px-3 py-1.5 font-semibold text-on-surface hover:border-primary dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-card)] dark:text-[#FAF3EA] cursor-pointer"
                        >
                          Đồng bộ lại hội thoại
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <ChatInput
          value={draftInput}
          onChange={(value) => setDraftByConv((prev) => ({ ...prev, [currentTurnKey]: value }))}
          onSend={() => handleSend()}
          disabled={chatInputDisabled}
          isSending={isSendingCurrent}
          modelSelect={(
            <ChatModelSelect
              key={currentTurnKey}
              models={models}
              modelsLoading={modelsLoading}
              modelsError={modelsError}
              selectedModel={selectedModel}
              unavailableModel={Boolean(preferredModel && !selectedModel)}
              isUpdatingModel={isUpdatingModel}
              onSelectModel={handleSelectModel}
              onRetryModels={loadModels}
            />
          )}
        />
      </div>

      {/* Modal xác nhận xóa cuộc trò chuyện */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-outline-variant/40 bg-surface p-6 shadow-xl dark:border-[var(--dark-border)] dark:bg-[var(--dark-bg-card)]">
            <h3 className="font-headline text-lg font-bold text-on-surface dark:text-[#FAF3EA]">
              Xóa cuộc trò chuyện
            </h3>
            <p className="text-sm text-on-surface-variant dark:text-[#C6B5A7]">
              Bạn có chắc muốn xóa cuộc trò chuyện &ldquo;{deleteTarget.title || 'Cuộc trò chuyện mới'}&rdquo;? Toàn bộ tin nhắn trong cuộc trò chuyện này sẽ bị xóa vĩnh viễn.
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-outline-variant/50 px-4 py-2 text-xs font-semibold text-on-surface hover:bg-black/5 dark:border-[var(--dark-border)] dark:text-[#FAF3EA] cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
              >
                {isDeleting ? 'Đang xóa...' : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ChatPage;

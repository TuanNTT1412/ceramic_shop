import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { cartApi } from '../api';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { getErrorMessage } from '../utils/format';

const CartContext = createContext(null);
const AddToCartContext = createContext(null);

export const CartProvider = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const toast = useToast();

  const [cartState, setCartState] = useState({
    cartId: null,
    items: [],
    totalItems: 0,
    totalAvailableItems: 0,
    totalPrice: 0,
  });
  const [isLoading, setIsLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const cartStateRef = useRef(cartState);
  const qtyRequestSeqRef = useRef({});

  useEffect(() => {
    cartStateRef.current = cartState;
  }, [cartState]);

  /**
   * Tải lại toàn bộ giỏ hàng từ máy chủ
   */
  const fetchCart = useCallback(async () => {
    if (!isAuthenticated) {
      setHasLoaded(false);
      setCartState({
        cartId: null,
        items: [],
        totalItems: 0,
        totalAvailableItems: 0,
        totalPrice: 0,
      });
      return;
    }

    setIsLoading(true);
    try {
      const res = await cartApi.getMyCart();
      if (res?.data) {
        setCartState({
          cartId: res.data.cartId,
          items: res.data.items || [],
          totalItems: res.data.totalItems || 0,
          totalAvailableItems: res.data.totalAvailableItems || 0,
          totalPrice: res.data.totalPrice || 0,
        });
      }
    } catch (err) {
      console.warn('Lỗi tải giỏ hàng:', err?.message);
    } finally {
      setIsLoading(false);
      setHasLoaded(true);
    }
  }, [isAuthenticated]);

  // Tự động tải giỏ hàng khi người dùng đăng nhập hoặc làm mới trang
  useEffect(() => {
    fetchCart();
  }, [fetchCart]);

  /**
   * Thêm sản phẩm (biến thể gốm) vào giỏ hàng
   * @param {string} variantId
   * @param {number} quantity
   */
  const addToCart = useCallback(
    async (variantId, quantity = 1) => {
      if (!isAuthenticated) {
        toast.warning('Vui lòng đăng nhập để thêm sản phẩm vào giỏ hàng');
        return false;
      }

      setIsLoading(true);
      try {
        await cartApi.addToCart({ variantId, quantity });
        await fetchCart();
        toast.success('Đã thêm sản phẩm vào giỏ hàng');
        return true;
      } catch (err) {
        toast.error(getErrorMessage(err, 'Không thể thêm vào giỏ hàng'));
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [isAuthenticated, fetchCart, toast]
  );

  /**
   * Cập nhật số lượng của một mục trong giỏ (Optimistic UI Update)
   * @param {string} itemId
   * @param {number} quantity
   */
  const updateQuantity = useCallback(
    async (itemId, quantity) => {
      if (quantity <= 0) {
        return removeItem(itemId);
      }

      const targetItem = cartStateRef.current.items.find((item) => item.id === itemId);
      if (!targetItem) return false;

      const previousQuantity = targetItem.quantity;
      const reqId = (qtyRequestSeqRef.current[itemId] || 0) + 1;
      qtyRequestSeqRef.current[itemId] = reqId;

      setCartState((prev) => {
        const nextItems = prev.items.map((item) =>
          item.id === itemId ? { ...item, quantity } : item
        );
        const nextTotalPrice = nextItems.reduce(
          (sum, item) =>
            sum + (item.isAvailable ? (Number(item.price) || 0) * (Number(item.quantity) || 0) : 0),
          0
        );
        return {
          ...prev,
          items: nextItems,
          totalPrice: nextTotalPrice,
        };
      });

      try {
        await cartApi.updateCartItem(itemId, quantity);
        return true;
      } catch (err) {
        if (qtyRequestSeqRef.current[itemId] === reqId) {
          setCartState((prev) => {
            const revertedItems = prev.items.map((item) =>
              item.id === itemId ? { ...item, quantity: previousQuantity } : item
            );
            const revertedTotalPrice = revertedItems.reduce(
              (sum, item) =>
                sum +
                (item.isAvailable ? (Number(item.price) || 0) * (Number(item.quantity) || 0) : 0),
              0
            );
            return {
              ...prev,
              items: revertedItems,
              totalPrice: revertedTotalPrice,
            };
          });
        }
        toast.error(getErrorMessage(err, 'Lỗi cập nhật số lượng'));
        return false;
      }
    },
    [toast]
  );

  /**
   * Xóa một mục khỏi giỏ hàng
   * @param {string} itemId
   */
  const removeItem = useCallback(
    async (itemId) => {
      setIsLoading(true);
      try {
        await cartApi.removeCartItem(itemId);
        await fetchCart();
        toast.info('Đã xóa sản phẩm khỏi giỏ hàng');
        return true;
      } catch (err) {
        toast.error(getErrorMessage(err, 'Lỗi xóa sản phẩm'));
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [fetchCart, toast]
  );

  /**
   * Xóa tất cả sản phẩm hết hàng hoặc ngừng kinh doanh
   */
  const clearUnavailable = useCallback(async () => {
    setIsLoading(true);
    try {
      await cartApi.clearUnavailableItems();
      await fetchCart();
      toast.info('Đã dọn dẹp các sản phẩm không khả dụng');
      return true;
    } catch (err) {
      toast.error(getErrorMessage(err, 'Lỗi dọn giỏ hàng'));
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [fetchCart, toast]);

  /**
   * Xóa sạch toàn bộ giỏ hàng
   */
  const clearCart = useCallback(async () => {
    setIsLoading(true);
    try {
      await cartApi.clearCart();
      setCartState({
        cartId: null,
        items: [],
        totalItems: 0,
        totalAvailableItems: 0,
        totalPrice: 0,
      });
      return true;
    } catch (err) {
      toast.error(getErrorMessage(err, 'Lỗi làm rỗng giỏ hàng'));
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  const totalItemsCount = useMemo(
    () => (cartState.items || []).reduce((total, item) => total + (Number(item.quantity) || 0), 0),
    [cartState.items]
  );

  const value = useMemo(
    () => ({
      cartState,
      cartId: cartState.cartId,
      items: cartState.items,
      totalItems: totalItemsCount,
      totalAvailableItems: cartState.totalAvailableItems,
      totalPrice: cartState.totalPrice,
      isLoading,
      hasLoaded,
      fetchCart,
      addToCart,
      updateQuantity,
      removeItem,
      clearUnavailable,
      clearCart,
    }),
    [
      cartState,
      totalItemsCount,
      isLoading,
      hasLoaded,
      fetchCart,
      addToCart,
      updateQuantity,
      removeItem,
      clearUnavailable,
      clearCart,
    ]
  );

  return (
    <AddToCartContext.Provider value={addToCart}>
      <CartContext.Provider value={value}>{children}</CartContext.Provider>
    </AddToCartContext.Provider>
  );
};

export const useAddToCart = () => {
  const addToCart = useContext(AddToCartContext);
  if (!addToCart) {
    throw new Error('useAddToCart must be used within a CartProvider');
  }
  return addToCart;
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};

export default CartContext;

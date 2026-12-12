/**
 * Bang dinh tuyen 10 Domain Microservices cho API Gateway.
 * authMode:
 *  - 'public'   : Khong bat buoc JWT tai gateway (VD: /auth/*, webhook, catalog public)
 *  - 'optional' : Neu co Bearer token thi xac thuc qua Identity Service va gan X-User-* headers
 *  - 'required' : Bat buoc Bearer token hop le qua Identity Service, thieu/sai tra 401 ngay tai Gateway
 */
function getServiceRoutes() {
  return [
    {
      name: 'identity-service',
      prefixes: ['/auth'],
      target: process.env.IDENTITY_SERVICE_URL || 'http://localhost:5001',
      authMode: 'public',
    },
    {
      name: 'identity-service',
      prefixes: ['/users'],
      target: process.env.IDENTITY_SERVICE_URL || 'http://localhost:5001',
      authMode: 'required',
    },
    {
      name: 'catalog-service',
      prefixes: ['/products', '/categories', '/attributes'],
      target: process.env.CATALOG_SERVICE_URL || 'http://localhost:5002',
      authMode: 'optional',
    },
    {
      name: 'return-service',
      prefixes: ['/returns'],
      target: process.env.RETURN_SERVICE_URL || 'http://localhost:5003',
      // Webhook /returns/:id/ai-inspection dung X-Ai-Service-Key nen de optional o Gateway
      authMode: 'optional',
    },
    {
      name: 'ceramic-assistant-service',
      prefixes: ['/chat'],
      target: process.env.CERAMIC_ASSISTANT_SERVICE_URL || 'http://localhost:5010',
      authMode: 'required',
    },
    {
      name: 'policy-service',
      prefixes: ['/policies'],
      target: process.env.POLICY_SERVICE_URL || 'http://localhost:5005',
      authMode: 'optional',
    },
    {
      name: 'policy-service',
      prefixes: ['/admin/policies'],
      target: process.env.POLICY_SERVICE_URL || 'http://localhost:5005',
      authMode: 'required',
    },
    {
      name: 'order-service',
      prefixes: ['/orders'],
      target: process.env.ORDER_SERVICE_URL || 'http://localhost:5006',
      authMode: 'required',
    },
    {
      name: 'cart-service',
      prefixes: ['/cart'],
      target: process.env.CART_SERVICE_URL || 'http://localhost:5007',
      authMode: 'required',
    },
    {
      name: 'payment-service',
      prefixes: ['/payments'],
      target: process.env.PAYMENT_SERVICE_URL || 'http://localhost:5008',
      // VNPay IPN & Return URL la public callback tu VNPay
      authMode: 'optional',
    },
    {
      name: 'review-service',
      prefixes: ['/reviews'],
      target: process.env.REVIEW_SERVICE_URL || 'http://localhost:5009',
      authMode: 'optional',
    },
    {
      name: 'marketing-service',
      prefixes: ['/newsletter'],
      target: process.env.MARKETING_SERVICE_URL || 'http://localhost:5011',
      authMode: 'public',
    },
    {
      name: 'marketing-service',
      prefixes: ['/admin/newsletter'],
      target: process.env.MARKETING_SERVICE_URL || 'http://localhost:5011',
      authMode: 'required',
    },
  ];
}

module.exports = { getServiceRoutes };

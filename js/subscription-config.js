(function () {
  const plans = [
    {
      id: 'promo_monthly',
      label: 'Introductory Month',
      shortLabel: 'Intro',
      price: 0.99,
      priceDisplay: '$0.99 first month',
      note: 'Once per account · then standard pricing',
      promo: true
    },
    {
      id: 'monthly',
      label: 'Monthly Premium',
      shortLabel: 'Monthly',
      price: 2.49,
      priceDisplay: '$2.49/month',
      note: 'Billed monthly'
    },
    {
      id: 'yearly',
      label: 'Annual Premium',
      shortLabel: 'Annual',
      price: 20,
      priceDisplay: '$20/year',
      note: 'Best value for regular journaling',
      highlight: true
    },
    {
      id: 'lifetime',
      label: 'Lifetime Premium',
      shortLabel: 'Lifetime',
      price: 49.99,
      priceDisplay: '$49.99 one-time',
      note: 'Single payment, lifetime access'
    }
  ];

  window.MJ_SUBSCRIPTION_CONFIG = {
    paymentRoute: '/payment',
    plans,
    benefits: [
      'Unlimited words per entry',
      'Advanced journal formatting',
      'Premium themes and customization',
      'AI-powered insights',
      'Mood analytics',
      'PDF and Excel exports',
      'PIN protection and multi-device sync'
    ]
  };
})();

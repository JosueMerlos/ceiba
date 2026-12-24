# Identity pack routes, mounted by config/routes.rb with `draw(:identity)` under /api/v1.
scope path: "auth" do
  post "login", to: "identity/sessions#create"
  get "session", to: "identity/sessions#show"
  delete "logout", to: "identity/sessions#destroy"
  delete "sessions", to: "identity/sessions#destroy_all"
  post "password-resets", to: "identity/password_resets#create"
  post "password-resets/confirmation", to: "identity/password_resets#confirm"
  post "password-resets/lookup", to: "identity/password_resets#lookup"
  post "second-factor", to: "identity/second_factors#create"
  delete "second-factor", to: "identity/second_factors#destroy"
  post "second-factor/enrollment", to: "identity/second_factor_enrollments#create"
  post "second-factor/enrollment/confirmation", to: "identity/second_factor_enrollments#confirm"
  post "totp", to: "identity/two_factor#create"
  post "totp/confirmation", to: "identity/two_factor#confirm"
end

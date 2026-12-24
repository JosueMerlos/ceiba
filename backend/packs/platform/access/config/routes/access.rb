# Routes of the organization > company > branch hierarchy, mounted by config/routes.rb with `draw(:access)` under /api/v1.
# They live in access, not tenancy, because each one resolves against the principal's memberships (Access::Authorization).
# Read-only, except creating and editing a branch under a company and a company's branding (GET and PATCH, multipart).
resources :organizations, only: %i[index show], controller: "access/organizations" do
  get "members", to: "access/members#index"
  patch "memberships/:id", to: "access/memberships#update"
  delete "memberships/:id", to: "access/memberships#destroy"
  resources :api_keys, only: %i[index create destroy], controller: "access/api_keys" do
    post "rotation", on: :member, action: :rotate
  end
  post "ownership_transfer", to: "access/ownership_transfers#create"
  resources :invitations, only: %i[create destroy], controller: "access/invitations" do
    post "resend", on: :member
  end
  resources :companies, only: %i[index show], controller: "access/companies" do
    # PATCH only (no PUT): it is the one method the request guard lets carry multipart.
    resource :branding, only: :show, controller: "access/brandings"
    patch "branding", to: "access/brandings#update"
    resources :branches, only: %i[index show create], controller: "access/branches"
    patch "branches/:id", to: "access/branches#update"
  end
end

# The link of an invitation is anonymous. Its token is "<organization>.<secret>": the default segment would not admit the
# dot, and the routing 404 of a real link would count toward the IP ban.
scope "invitations/:token", constraints: { token: %r{[^/]+} } do
  get "/", to: "access/invitation_acceptances#show"
  post "accept", to: "access/invitation_acceptances#create"
  post "accept/totp", to: "access/invitation_acceptances#totp"
  post "accept/totp/confirmation", to: "access/invitation_acceptances#confirm_totp"
end

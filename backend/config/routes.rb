Rails.application.routes.draw do
  # Operator tools, outside /api (their forms are not JSON): on the back-office host and with a full operator session,
  # or the route does not exist.
  constraints(Api::BackofficeHost) do
    constraints(Backoffice::StaffConstraint) do
      mount Backoffice::Console.sidekiq => OperatorTools::SIDEKIQ, as: :backoffice_sidekiq
      mount Backoffice::Console.flipper => OperatorTools::FLIPPER, as: :backoffice_flipper
    end
  end

  # Everything else lives under /api: the proxy does not strip the prefix, so development and production match.
  # format: false because the API takes no format extension (/login.json would dodge the per-path Rack::Attack rules).
  scope path: "api", format: false do
    get "health", to: "health#show"
    get "ready", to: "ready#show"

    # Swagger UI and the versioned contract: development, test and staging only.
    if Api::Docs.enabled?
      mount Rswag::Ui::Engine => "docs"
      mount Rswag::Api::Engine => "docs"
    end

    # API v1. Each pack contributes its controllers under Api::V1::<Pack>.
    scope path: "v1", module: "api/v1" do
      draw(:identity)
      draw(:access)
      draw(:modules)
      draw(:customers)
      draw(:notifications)
      draw(:imports)
      draw(:appointments)
      draw(:backoffice_support)
    end

    # Public API v1: anonymous, by company slug. Each pack contributes its controllers under Api::Public::V1::<Pack>.
    scope path: "public/v1", module: "api/public/v1" do
      draw(:tenancy_public)
      draw(:appointments_public)
    end

    # Operator API: the back-office host only. Anywhere else these routes do not exist.
    constraints(Api::BackofficeHost) do
      scope(path: "v1/platform", module: "api/platform") { draw(:backoffice) }
    end

    # Provider webhooks (anonymous, signed by the provider).
    scope path: "webhooks" do
      draw(:notifications_webhooks)
    end

    # Files: only the proxy of a rendered branding variant, under /api so the proxy reaches Rails.
    scope path: "storage" do
      draw(:tenancy_storage)
    end
  end
end

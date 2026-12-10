module Appointments
  # What every anonymous endpoint of the booking page shares.
  #
  # `public_company` opens the tenant of the company named by the slug in the route, the only thing an anonymous caller names,
  # and then checks the company's doors: `:booking` (active, with public booking on: availability and booking) or `:active`
  # (only active: the page, which still shows how to call). Reads open the context read-only; booking passes `writable: true`.
  # Declare it AFTER `requires_module`: the context is prepended, so it wraps everything, while the doors are a before action
  # that must come after the module gate (they read the module's settings).
  #
  # `public_visible_errors` lists the only use case errors an endpoint tells apart (they describe the request, never the
  # company's data); any other error of those classes is the same 404 as a closed door.
  #
  # An unknown slug, like any closed door, is PublicAvailability::Closed.
  module PublicCompany
    extend ActiveSupport::Concern

    DOORS = {
      booking: ->(company) { PublicAvailability::Gate.open_company!(company) },
      active: ->(company) { raise PublicAvailability::Closed unless company.active? }
    }.freeze

    class_methods do
      def public_company(doors:, writable: false)
        check = DOORS.fetch(doors)
        before_action { check.call(Current.context.company) }
        prepend_around_action { |controller, action| controller.send(:open_public_company, read_only: !writable, &action) }
      end

      def public_visible_errors(*errors, on:)
        visible = errors.freeze
        rescue_from(*on) do |error|
          shown = error.errors.all? { visible.include?([ it[:field], it[:code] ]) }
          render_problem(shown ? error : PublicAvailability::Closed.new)
        end
      end
    end

    private

    def open_public_company(read_only:, &)
      found = ::Tenancy::PublicDirectory.company_by_slug(request.path_parameters[:slug])
      raise PublicAvailability::Closed unless found

      ::Tenancy.with_context(organization: found[:organization], company: found[:company], read_only:, &)
    end
  end
end

module Appointments
  # Opens the tenant of the company named by the slug in the route, the only thing an anonymous caller names. An unknown slug is
  # the same 404 as any closed door (PublicAvailability::Closed). Reads open the context read-only; a controller that writes
  # (booking) declares `public_company writable: true`.
  module PublicCompany
    extend ActiveSupport::Concern

    class_methods do
      def public_company(writable: false)
        prepend_around_action(writable ? :within_writable_public_company : :within_public_company)
      end
    end

    private

    def within_public_company(&) = open_public_company(read_only: true, &)

    def within_writable_public_company(&) = open_public_company(read_only: false, &)

    def open_public_company(read_only:, &)
      found = ::Tenancy::PublicDirectory.company_by_slug(request.path_parameters[:slug])
      raise ::Appointments::PublicAvailability::Closed unless found

      ::Tenancy.with_context(organization: found[:organization], company: found[:company], read_only:, &)
    end
  end
end

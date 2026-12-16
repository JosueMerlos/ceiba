module Appointments
  # What every endpoint of a signed appointment link shares: the token in the route is resolved inside the company opened from
  # the slug and becomes the request's principal (Access::Principal::PublicToken), so the idempotency key and the audit trail
  # are scoped to the link. A used link still resolves here, so a retry with the same key replays its answer; whether the
  # link still works is decided by each action (ManageLink.usable?). An unknown token, or another company's, is
  # ManageLink::Invalid. Declare `manage_link` after `public_company` and before `idempotent`.
  module ManageLinkPrincipal
    extend ActiveSupport::Concern

    # The body is checked key by key (manage_body): Rails must not add the controller-named copy of it.
    included { wrap_parameters false }

    class_methods do
      def manage_link = before_action(:resolve_manage_link)
    end

    private

    attr_reader :manage_link

    def resolve_manage_link
      @manage_link = ManageLink.resolve(company: Current.context.company, token: request.path_parameters[:token]) || raise(ManageLink::Invalid)
      Current.principal = ::Access::Principal::PublicToken.new(id: @manage_link.id, appointment_id: @manage_link.appointment_id)
    end

    def usable_manage_link!
      raise ManageLink::Invalid unless ManageLink.usable?(manage_link, now: Time.current)

      manage_link
    end

    # The request must carry no body keys but `keys`: a link reaches one appointment, and nothing in the body can name another.
    def manage_body(keys = [])
      strict_object(request.request_parameters, keys, name: :body) { |value| value.is_a?(String) }
    end

    def render_managed(link, status: :ok, **extra)
      view = ManagedView.call(link: link.reload, now: Time.current)
      render json: { data: ManagedAppointmentSerializer.new(view).serializable_hash, **extra }, status:
    end
  end
end

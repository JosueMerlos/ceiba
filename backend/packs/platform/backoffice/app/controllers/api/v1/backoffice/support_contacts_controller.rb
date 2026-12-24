module Api
  module V1
    module Backoffice
      # Shows a customer's masked phone or email to the operator, on record before it is read.
      class SupportContactsController < ::Api::BaseController
        include SupportAuthentication

        FIELDS = %w[phone_e164 email].freeze
        UUID = /\A\h{8}-\h{4}-\h{4}-\h{4}-\h{12}\z/

        skip_authorization! reason: "la autorización es el grant de soporte: se comprueba platform.customer.read con su principal", only: :create
        before_action :authenticate_support_session!

        def create
          fields = params[:fields]
          raise ::Backoffice::SupportFieldsInvalid unless fields.is_a?(Array) && fields.any? && (fields - FIELDS).empty?

          customer_id = params[:customer_id]
          raise ActiveRecord::RecordNotFound, "No se encontró el recurso" unless UUID.match?(customer_id)

          @support.record("support.pii_revealed", customer_id:, fields: fields.uniq)
          response.headers["Cache-Control"] = "no-store"
          render json: { data: read_contact(customer_id, fields.uniq) }
        end

        private

        def read_contact(customer_id, fields)
          organization_id = @support.grant.organization_id
          ::Access.with_context(principal: @support.principal, organization_id:, read_only: true) do
            raise Pundit::NotAuthorizedError, "platform.customer.read" unless
              @support.principal.can?("platform.customer.read", ::Access::Scope.organization(organization_id))

            ::Customers::RevealContact.call(customer_id:, fields:)
          end
        end
      end
    end
  end
end

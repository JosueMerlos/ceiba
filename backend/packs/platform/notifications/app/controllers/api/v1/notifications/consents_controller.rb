module Api
  module V1
    module Notifications
      # A customer's consents, read and recorded from the route's branch. The customer is looked up in the route's company,
      # so one of another company is a 404, and so is a consent that is not of THIS customer (acts_as_tenant only scopes
      # by organization). Inside this namespace `Notifications` is Api::V1::Notifications: the pack is `::Notifications`.
      class ConsentsController < ::Api::BaseController
        before_action :load_customer

        def index
          authorize @customer, :index?, policy_class: ::Notifications::ConsentPolicy
          render json: { data: ::Notifications::Consent.history(company:, customer: @customer.id).map { |consent| serialize(consent) } }
        end

        def create
          authorize @customer, :create?, policy_class: ::Notifications::ConsentPolicy
          attributes = consent_params
          existing = ::Notifications::Consent.current(company:, customer: @customer.id, **attributes)
          consent = ::Notifications::Consent.grant(company:, customer: @customer.id, **attributes, source: "staff_entry", evidence:)
          render json: { data: serialize(consent) }, status: existing ? :ok : :created
        end

        def destroy
          authorize @customer, :destroy?, policy_class: ::Notifications::ConsentPolicy
          consent = ::Notifications::Consent.history(company:, customer: @customer.id).find { |record| record.id == params[:id] }
          raise ActiveRecord::RecordNotFound unless consent

          if consent.current?
            ::Notifications::Consent.revoke(company:, customer: @customer.id, purpose: consent.purpose, channel: consent.channel,
                                            source: "staff_entry", evidence:)
          end
          head :no_content
        end

        private

        def load_customer
          @customer = ::Customers::Contact.find(id: params[:customer_id], company:) || raise(ActiveRecord::RecordNotFound)
        end

        def company = Current.context.company

        def evidence = { actor_id: Current.principal.id }

        def serialize(consent) = ::Notifications::ConsentSerializer.new(consent).serializable_hash

        def consent_params
          values = typed_params(purpose: String, channel: String)
          { purpose: values[:purpose], channel: values[:channel] }
        end
      end
    end
  end
end

module Api
  module Platform
    module Backoffice
      class OrganizationsController < ::Api::Platform::BaseController
        SIGNUP_FIELDS = {
          "organization" => %w[name legal_name],
          "company" => %w[name slug business_type currency],
          "branch" => %w[name address phone_e164 time_zone]
        }.freeze

        def index
          status = text_filter(:status)
          raise ActionController::BadRequest, "status debe ser active o suspended" if status && ::Backoffice::OrganizationDirectory::STATUSES.exclude?(status)

          rows, page = ::Backoffice::OrganizationDirectory.page(query: text_filter(:q), status:, after: params[:after])
          render json: { data: rows, page: }
        end

        def show = render_organization(params[:id])

        def create
          result = ::Tenancy::ProvisionOrganization.call(**signup_params)
          render_organization(result.organization.id, status: :created)
        end

        private

        def render_organization(id, status: :ok)
          render json: { data: ::Backoffice::OrganizationDirectory.find!(id) }, status:
        end

        def text_filter(name)
          value = params[name]
          raise ActionController::BadRequest, "#{name} debe ser texto" unless value.nil? || (value.is_a?(String) && value.valid_encoding? && value.exclude?("\u0000"))

          value&.strip.presence
        end

        # { organization:, company:, branch: } with only the known text fields; anything else is a 400, never ignored.
        def signup_params
          SIGNUP_FIELDS.to_h do |section, fields|
            values = request.request_parameters[section]
            raise ActionController::ParameterMissing, section unless values.is_a?(Hash)

            unknown = values.keys - fields
            invalid = values.reject { |_, value| value.nil? || (value.is_a?(String) && value.valid_encoding? && value.exclude?("\u0000")) }.keys
            raise ActionController::BadRequest, "Campos inválidos en #{section}: #{(unknown | invalid).join(', ')}" if unknown.any? || invalid.any?

            [ section.to_sym, values.symbolize_keys ]
          end
        end
      end
    end
  end
end

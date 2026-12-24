module Api
  module Platform
    module Backoffice
      class SlugAvailabilitiesController < ::Api::Platform::BaseController
        def show
          slug = params.expect(:slug)
          raise ActionController::BadRequest, "slug debe ser texto" unless slug.is_a?(String) && slug.valid_encoding? && slug.exclude?("\u0000")

          render json: { data: ::Tenancy::SlugAvailability.call(slug).to_h }
        end
      end
    end
  end
end
